from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

import joblib
import lightgbm
import numpy
import pandas
import sklearn

from .config import (
    ADHERENCE_FEATURE_NAMES,
    DEFAULT_ARTIFACTS_DIR,
    SHADOW_MODE_ONLY,
    STRENGTH_FEATURE_NAMES,
)


@dataclass
class LoadedModelBundle:
    version: str
    manifest: dict[str, Any]
    metrics: dict[str, Any]
    strength_model: Any
    strength_medians: dict[str, float]
    adherence_pipeline: Any
    adherence_train_rate: float


def save_versioned_bundle(
    *,
    version: str,
    strength_model: Any,
    strength_medians: dict[str, float],
    adherence_pipeline: Any,
    adherence_train_rate: float,
    metrics: dict[str, Any],
    metadata: dict[str, Any],
    artifacts_dir: Path = DEFAULT_ARTIFACTS_DIR,
) -> Path:
    bundle_dir = artifacts_dir / version
    bundle_dir.mkdir(parents=True, exist_ok=True)

    joblib.dump(
        {"model": strength_model, "medians": strength_medians},
        bundle_dir / "strength_model.joblib",
    )
    joblib.dump(
        {"pipeline": adherence_pipeline, "train_positive_rate": adherence_train_rate},
        bundle_dir / "adherence_model.joblib",
    )

    created_at = datetime.now(timezone.utc).isoformat()
    manifest = {
        "version": version,
        "created_at": created_at,
        "shadow_mode_only": SHADOW_MODE_ONLY,
        "strength_features": STRENGTH_FEATURE_NAMES,
        "adherence_features": ADHERENCE_FEATURE_NAMES,
        "library_versions": {
            "lightgbm": lightgbm.__version__,
            "scikit_learn": sklearn.__version__,
            "pandas": pandas.__version__,
            "numpy": numpy.__version__,
        },
        **metadata,
    }

    (bundle_dir / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    (bundle_dir / "metrics.json").write_text(json.dumps(metrics, indent=2), encoding="utf-8")

    artifacts_dir.mkdir(parents=True, exist_ok=True)
    (artifacts_dir / "latest.json").write_text(
        json.dumps({"version": version, "updated_at": created_at}, indent=2),
        encoding="utf-8",
    )
    return bundle_dir


def resolve_latest_version(artifacts_dir: Path = DEFAULT_ARTIFACTS_DIR) -> Optional[str]:
    latest_path = artifacts_dir / "latest.json"
    if not latest_path.exists():
        return None
    data = json.loads(latest_path.read_text(encoding="utf-8"))
    version = data.get("version")
    return str(version) if version else None


def load_versioned_bundle(
    version: Optional[str] = None,
    artifacts_dir: Path = DEFAULT_ARTIFACTS_DIR,
) -> LoadedModelBundle:
    chosen = version or resolve_latest_version(artifacts_dir)
    if not chosen:
        raise FileNotFoundError(f"No model version found under {artifacts_dir}")

    bundle_dir = artifacts_dir / chosen
    if not bundle_dir.exists():
        raise FileNotFoundError(f"Model version directory does not exist: {bundle_dir}")

    manifest = json.loads((bundle_dir / "manifest.json").read_text(encoding="utf-8"))
    metrics = json.loads((bundle_dir / "metrics.json").read_text(encoding="utf-8"))
    strength_blob = joblib.load(bundle_dir / "strength_model.joblib")
    adherence_blob = joblib.load(bundle_dir / "adherence_model.joblib")

    return LoadedModelBundle(
        version=chosen,
        manifest=manifest,
        metrics=metrics,
        strength_model=strength_blob["model"],
        strength_medians=strength_blob["medians"],
        adherence_pipeline=adherence_blob["pipeline"],
        adherence_train_rate=float(adherence_blob["train_positive_rate"]),
    )
