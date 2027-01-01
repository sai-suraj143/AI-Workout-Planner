# AdaptiveFit ML (Shadow Mode)

Private Python pipeline for consented, pseudonymous workout modeling and shadow-mode inference.

## Privacy & Safety Guarantees
- **Consent-only export**: `server` exports only users with `modelTrainingConsent.granted === true` and `withdrawnAt == null`.
- **Pseudonymous IDs**: IDs are domain-separated HMAC-SHA256 hashes generated with `ML_EXPORT_SALT`. Names, emails, password hashes, raw ObjectIds, and free-text notes are omitted.
- **No future leakage**: Features strictly use records with `available_time < prediction_date`. Tests fail immediately if mutating future or target records alters any feature.
- **Shadow mode only**: Express calls the private FastAPI endpoint with a short timeout (`ML_SERVICE_TIMEOUT_MS`, default `500` ms), falls back to coaching rules on any error/timeout, and never returns ML predictions to users.

## Python Dependencies (in `pyproject.toml`)
- `numpy`, `pandas`: tabular feature engineering and numerical computations.
- `scikit-learn`: `SimpleImputer`, `StandardScaler`, `LogisticRegression` adherence pipeline and evaluation metrics.
- `lightgbm`: gradient-boosted regression model (`LGBMRegressor`) for next-session estimated 1RM forecasting.
- `joblib`: versioned model serialization.
- `pydantic`, `fastapi`, `uvicorn`: validated, private, authenticated HTTP inference server.
- `pytest`, `httpx` (dev): test suite and FastAPI `TestClient`.

## Setup
```bash
cd ml
uv venv --python 3.12 .venv
uv pip install --python .venv/bin/python -e ".[dev]"
```

## Export Consented Data (from `server/`)
```bash
cd server
npm run build
ML_EXPORT_SALT="<at-least-16-char-random-secret>" npm run ml:export -- --out ../ml/data/consented_export.json
```

## Train Versioned Shadow Models
Dry run on deterministic synthetic data (no real user data):
```bash
cd ml
.venv/bin/python -m adaptivefit_ml.train --synthetic --version v0-synthetic
```
Train on consented export:
```bash
cd ml
.venv/bin/python -m adaptivefit_ml.train --input data/consented_export.json
```
Artifacts are saved under `ml/artifacts/<version>/`: `strength_model.joblib`, `adherence_model.joblib`, `manifest.json`, and `metrics.json` (with baselines vs models on both `time_split` and `held_out_users`), plus `ml/artifacts/latest.json`.

## Run Private FastAPI Service
Bind to loopback or a private internal network only:
```bash
cd ml
ML_SERVICE_TOKEN="<at-least-16-char-random-secret>" \
  .venv/bin/uvicorn adaptivefit_ml.api:app --host 127.0.0.1 --port 8001
```
Endpoints (all require `Authorization: Bearer <ML_SERVICE_TOKEN>` and fail closed with `503` if the token is unset):
- `GET /internal/v1/health`
- `POST /internal/v1/shadow/predict`

## Run Tests
```bash
cd ml
.venv/bin/pytest
```
