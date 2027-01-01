from __future__ import annotations

import hmac
import logging
import os
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

import pandas as pd
from fastapi import Depends, FastAPI, Header, HTTPException, Response, status

from .config import ADHERENCE_FEATURE_NAMES, DEFAULT_ARTIFACTS_DIR, STRENGTH_FEATURE_NAMES
from .models.adherence import predict_adherence_proba
from .models.strength import predict_strength
from .registry import LoadedModelBundle, load_versioned_bundle
from .schema import (
    AdherencePredictionItem,
    HealthResponse,
    ShadowPredictRequest,
    ShadowPredictResponse,
    StrengthPredictionItem,
)

logger = logging.getLogger("adaptivefit.ml")
MIN_SERVICE_TOKEN_LEN = 16


def _extract_bearer_token(authorization: Optional[str]) -> Optional[str]:
    if not authorization:
        return None
    parts = authorization.strip().split(" ", 1)
    if len(parts) != 2 or parts[0].lower() != "bearer":
        return None
    return parts[1].strip() or None


def create_app(
    *,
    service_token: Optional[str] = None,
    artifacts_dir: Optional[Path] = None,
    model_version: Optional[str] = None,
) -> FastAPI:
    app = FastAPI(
        title="AdaptiveFit ML Shadow Service",
        version="0.1.0",
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
    )

    resolved_artifacts = artifacts_dir or Path(
        os.environ.get("ML_ARTIFACTS_DIR", str(DEFAULT_ARTIFACTS_DIR))
    )
    resolved_version = model_version or os.environ.get("ML_MODEL_VERSION") or None

    state: dict[str, Optional[LoadedModelBundle]] = {"bundle": None}

    def get_expected_token() -> str:
        token = service_token if service_token is not None else os.environ.get("ML_SERVICE_TOKEN", "")
        if not token or len(token) < MIN_SERVICE_TOKEN_LEN:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="ML service authentication token is not configured.",
            )
        return token

    def require_service_auth(
        authorization: Optional[str] = Header(default=None),
    ) -> None:
        expected = get_expected_token()
        provided = _extract_bearer_token(authorization)
        if not provided or not hmac.compare_digest(provided, expected):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Unauthorized",
                headers={"WWW-Authenticate": "Bearer"},
            )

    def get_bundle() -> LoadedModelBundle:
        if state["bundle"] is None:
            try:
                state["bundle"] = load_versioned_bundle(
                    version=resolved_version,
                    artifacts_dir=resolved_artifacts,
                )
            except FileNotFoundError as exc:
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="No trained ML model bundle is available.",
                ) from exc
        return state["bundle"]

    @app.middleware("http")
    async def shadow_headers(request, call_next):
        response = await call_next(request)
        response.headers["X-Shadow-Mode"] = "true"
        response.headers["Cache-Control"] = "no-store"
        return response

    @app.get(
        "/internal/v1/health",
        response_model=HealthResponse,
        dependencies=[Depends(require_service_auth)],
    )
    async def health() -> HealthResponse:
        bundle: Optional[LoadedModelBundle] = None
        try:
            bundle = get_bundle()
        except HTTPException:
            bundle = None
        loaded = ["strength_lightgbm", "adherence_logistic_regression"] if bundle is not None else []
        return HealthResponse(
            status="ok",
            model_version=bundle.version if bundle is not None else None,
            shadow_mode=True,
            loaded_models=loaded,
        )

    @app.post(
        "/internal/v1/shadow/predict",
        response_model=ShadowPredictResponse,
        dependencies=[Depends(require_service_auth)],
    )
    async def shadow_predict(
        payload: ShadowPredictRequest,
        response: Response,
    ) -> ShadowPredictResponse:
        t0 = time.perf_counter()
        bundle = get_bundle()

        strength_predictions: list[StrengthPredictionItem] = []
        if payload.strength_requests:
            rows = [
                {col: req.features.get(col) for col in STRENGTH_FEATURE_NAMES}
                for req in payload.strength_requests
            ]
            strength_df = pd.DataFrame(rows, columns=STRENGTH_FEATURE_NAMES)
            raw_preds = predict_strength(
                bundle.strength_model,
                bundle.strength_medians,
                strength_df,
            )
            for req, pred in zip(payload.strength_requests, raw_preds):
                prev_e1rm = req.features.get("prev_e1rm_1")
                strength_predictions.append(
                    StrengthPredictionItem(
                        exercise_key=req.exercise_key,
                        predicted_e1rm_kg=round(float(pred), 3) if prev_e1rm is not None else None,
                        baseline_last_e1rm_kg=round(float(prev_e1rm), 3) if prev_e1rm is not None else None,
                        is_estimate=True,
                    )
                )

        adherence_prediction: Optional[AdherencePredictionItem] = None
        if payload.adherence_features is not None:
            row = {col: payload.adherence_features.get(col) for col in ADHERENCE_FEATURE_NAMES}
            adherence_df = pd.DataFrame([row], columns=ADHERENCE_FEATURE_NAMES)
            prob = float(predict_adherence_proba(bundle.adherence_pipeline, adherence_df)[0])
            prior_rate = payload.adherence_features.get("prior_adherence_rate")
            baseline_rate = (
                float(prior_rate)
                if prior_rate is not None
                else bundle.adherence_train_rate
            )
            adherence_prediction = AdherencePredictionItem(
                completion_probability=round(prob, 4),
                baseline_prior_rate=round(baseline_rate, 4),
            )

        latency_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        response.headers["X-Shadow-Latency-Ms"] = str(latency_ms)
        # Log aggregate metrics only — never log identifiers or raw feature payloads.
        logger.info(
            "shadow_predict version=%s strength_count=%d has_adherence=%s latency_ms=%.2f",
            bundle.version,
            len(strength_predictions),
            adherence_prediction is not None,
            latency_ms,
        )

        return ShadowPredictResponse(
            model_version=bundle.version,
            shadow_mode=True,
            predicted_at=datetime.now(timezone.utc).isoformat(),
            strength_predictions=strength_predictions,
            adherence_prediction=adherence_prediction,
        )

    return app


app = create_app()
