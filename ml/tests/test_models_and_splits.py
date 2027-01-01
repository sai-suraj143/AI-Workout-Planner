from __future__ import annotations

import json
from pathlib import Path

from adaptivefit_ml.features import build_adherence_dataset, build_strength_dataset
from adaptivefit_ml.registry import load_versioned_bundle, resolve_latest_version
from adaptivefit_ml.splits import make_time_and_user_splits
from adaptivefit_ml.synthetic import generate_synthetic_export
from adaptivefit_ml.train import run_training


def test_time_and_heldout_user_splits_are_disjoint() -> None:
    payload = generate_synthetic_export(n_users=12, sessions_per_user=12, seed=42)
    df = build_strength_dataset(payload)
    splits = make_time_and_user_splits(df, holdout_user_fraction=0.25, time_test_fraction=0.25, seed=42)

    assert len(splits.holdout_user_ids) >= 1
    assert set(splits.train_user_ids).isdisjoint(splits.holdout_user_ids)
    assert splits.train["prediction_date"].max() < splits.time_test["prediction_date"].min()
    assert set(splits.held_out_users["pseudo_user_id"]).isdisjoint(splits.train["pseudo_user_id"])


def test_baselines_lightgbm_logreg_and_versioned_bundle(tmp_path: Path) -> None:
    payload = generate_synthetic_export(n_users=20, sessions_per_user=16, seed=42)
    bundle_dir, metrics = run_training(
        payload,
        artifacts_dir=tmp_path,
        version="v-test-001",
        seed=42,
        data_source="synthetic",
    )

    assert bundle_dir == tmp_path / "v-test-001"
    assert (bundle_dir / "strength_model.joblib").exists()
    assert (bundle_dir / "adherence_model.joblib").exists()
    assert (bundle_dir / "manifest.json").exists()
    assert (bundle_dir / "metrics.json").exists()
    assert resolve_latest_version(tmp_path) == "v-test-001"

    manifest = json.loads((bundle_dir / "manifest.json").read_text(encoding="utf-8"))
    assert manifest["shadow_mode_only"] is True
    assert manifest["version"] == "v-test-001"

    # Both time split and held-out user reports include baselines and model metrics.
    for split_key in ("time_split", "held_out_users"):
        s_split = metrics["strength_forecast"][split_key]
        assert "last_value" in s_split["baselines"]
        assert "rolling_mean_3" in s_split["baselines"]
        assert s_split["lightgbm"]["n"] > 0
        assert s_split["lightgbm"]["mae"] is not None

        a_split = metrics["adherence_model"][split_key]
        assert "global_rate" in a_split["baselines"]
        assert "prior_user_rate" in a_split["baselines"]
        assert a_split["logistic_regression"]["n"] > 0
        assert a_split["logistic_regression"]["log_loss"] is not None

    loaded = load_versioned_bundle(artifacts_dir=tmp_path)
    assert loaded.version == "v-test-001"
    assert 0.0 <= loaded.adherence_train_rate <= 1.0
    assert build_adherence_dataset(payload)["target_completed"].isin([0, 1]).all()
