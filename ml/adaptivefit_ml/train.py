from __future__ import annotations

import argparse
import json
from datetime import datetime, timezone
from pathlib import Path

from .config import (
    DEFAULT_ARTIFACTS_DIR,
    DEFAULT_EXPORT_PATH,
    DEFAULT_HOLDOUT_USER_FRACTION,
    DEFAULT_TIME_TEST_FRACTION,
    RANDOM_SEED,
    SHADOW_MODE_ONLY,
)
from .features import build_adherence_dataset, build_strength_dataset
from .models.adherence import evaluate_adherence_split, fit_adherence_model
from .models.strength import evaluate_strength_split, fit_strength_model
from .registry import save_versioned_bundle
from .schema import TrainingExportPayload
from .splits import make_time_and_user_splits
from .synthetic import generate_synthetic_export


def run_training(
    payload: TrainingExportPayload,
    *,
    artifacts_dir: Path = DEFAULT_ARTIFACTS_DIR,
    version: str | None = None,
    holdout_user_fraction: float = DEFAULT_HOLDOUT_USER_FRACTION,
    time_test_fraction: float = DEFAULT_TIME_TEST_FRACTION,
    seed: int = RANDOM_SEED,
    data_source: str = "consented_export",
) -> tuple[Path, dict]:
    model_version = version or datetime.now(timezone.utc).strftime("v%Y%m%dT%H%M%SZ")

    strength_df = build_strength_dataset(payload)
    adherence_df = build_adherence_dataset(payload)

    if strength_df.empty:
        raise ValueError("Strength dataset is empty; need at least 2 sessions per exercise.")
    if adherence_df.empty:
        raise ValueError("Adherence dataset is empty; need completed/abandoned workout logs.")

    strength_splits = make_time_and_user_splits(
        strength_df,
        holdout_user_fraction=holdout_user_fraction,
        time_test_fraction=time_test_fraction,
        seed=seed,
    )
    adherence_splits = make_time_and_user_splits(
        adherence_df,
        holdout_user_fraction=holdout_user_fraction,
        time_test_fraction=time_test_fraction,
        seed=seed,
    )

    strength_model, strength_medians = fit_strength_model(strength_splits.train, seed=seed)
    adherence_pipeline, adherence_train_rate = fit_adherence_model(adherence_splits.train, seed=seed)

    metrics = {
        "model_version": model_version,
        "shadow_mode_only": SHADOW_MODE_ONLY,
        "data_source": data_source,
        "strength_forecast": {
            "target": "next_session_best_e1rm_kg",
            "time_cutoff_iso": strength_splits.time_cutoff_iso,
            "counts": {
                "train": int(len(strength_splits.train)),
                "time_test": int(len(strength_splits.time_test)),
                "held_out_users": int(len(strength_splits.held_out_users)),
            },
            "time_split": evaluate_strength_split(strength_model, strength_medians, strength_splits.time_test),
            "held_out_users": evaluate_strength_split(strength_model, strength_medians, strength_splits.held_out_users),
        },
        "adherence_model": {
            "target": "session_completed_binary",
            "train_positive_rate": round(adherence_train_rate, 4),
            "time_cutoff_iso": adherence_splits.time_cutoff_iso,
            "counts": {
                "train": int(len(adherence_splits.train)),
                "time_test": int(len(adherence_splits.time_test)),
                "held_out_users": int(len(adherence_splits.held_out_users)),
            },
            "time_split": evaluate_adherence_split(adherence_pipeline, adherence_train_rate, adherence_splits.time_test),
            "held_out_users": evaluate_adherence_split(adherence_pipeline, adherence_train_rate, adherence_splits.held_out_users),
        },
    }

    metadata = {
        "data_source": data_source,
        "data_schema_version": payload.schemaVersion,
        "consent_version": payload.modelTrainingConsentVersion,
        "consented_user_count": payload.userCount,
        "workout_log_count": payload.workoutLogCount,
        "seed": seed,
        "split_info": {
            "holdout_user_fraction": holdout_user_fraction,
            "time_test_fraction": time_test_fraction,
            "strength_holdout_user_count": len(strength_splits.holdout_user_ids),
            "adherence_holdout_user_count": len(adherence_splits.holdout_user_ids),
        },
    }

    bundle_dir = save_versioned_bundle(
        version=model_version,
        strength_model=strength_model,
        strength_medians=strength_medians,
        adherence_pipeline=adherence_pipeline,
        adherence_train_rate=adherence_train_rate,
        metrics=metrics,
        metadata=metadata,
        artifacts_dir=artifacts_dir,
    )
    return bundle_dir, metrics


def main() -> None:
    parser = argparse.ArgumentParser(description="Train AdaptiveFit shadow-mode ML models")
    parser.add_argument("--input", type=Path, default=DEFAULT_EXPORT_PATH, help="Path to consented export JSON")
    parser.add_argument("--artifacts-dir", type=Path, default=DEFAULT_ARTIFACTS_DIR, help="Output directory for versioned artifacts")
    parser.add_argument("--version", type=str, default=None, help="Explicit model version tag")
    parser.add_argument("--synthetic", action="store_true", help="Train on deterministic synthetic data (dry run, no real user data)")
    parser.add_argument("--seed", type=int, default=RANDOM_SEED)
    args = parser.parse_args()

    if args.synthetic:
        payload = generate_synthetic_export(seed=args.seed)
        source = "synthetic"
    else:
        raw = json.loads(args.input.read_text(encoding="utf-8"))
        payload = TrainingExportPayload.model_validate(raw)
        source = "consented_export"

    bundle_dir, metrics = run_training(
        payload,
        artifacts_dir=args.artifacts_dir,
        version=args.version,
        seed=args.seed,
        data_source=source,
    )
    print(f"[ml:train] Saved versioned shadow bundle to {bundle_dir}")
    print(json.dumps(metrics, indent=2))


if __name__ == "__main__":
    main()
