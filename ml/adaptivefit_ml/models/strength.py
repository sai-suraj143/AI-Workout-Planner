from __future__ import annotations

import numpy as np
import pandas as pd
from lightgbm import LGBMRegressor

from ..config import RANDOM_SEED, STRENGTH_FEATURE_NAMES
from .baselines import (
    best_baseline_mae,
    evaluate_strength_baselines,
    regression_metrics,
)


def build_strength_model(seed: int = RANDOM_SEED) -> LGBMRegressor:
    return LGBMRegressor(
        objective="regression",
        n_estimators=120,
        learning_rate=0.05,
        num_leaves=15,
        min_child_samples=8,
        subsample=0.85,
        colsample_bytree=0.85,
        reg_alpha=0.1,
        reg_lambda=1.0,
        random_state=seed,
        n_jobs=1,
        verbose=-1,
    )


def fit_strength_model(
    train_df: pd.DataFrame,
    seed: int = RANDOM_SEED,
) -> tuple[LGBMRegressor, dict[str, float]]:
    if train_df.empty:
        raise ValueError("Cannot train strength model on an empty training split.")
    X_train = train_df[STRENGTH_FEATURE_NAMES].astype(float)
    y_train = train_df["target_e1rm_kg"].astype(float).to_numpy()
    medians = {
        col: float(X_train[col].median()) if not X_train[col].dropna().empty else 0.0
        for col in STRENGTH_FEATURE_NAMES
    }
    X_train_filled = X_train.fillna(medians)
    model = build_strength_model(seed=seed)
    model.fit(X_train_filled, y_train)
    return model, medians


def predict_strength(
    model: LGBMRegressor,
    medians: dict[str, float],
    features_df: pd.DataFrame,
) -> np.ndarray:
    X = features_df.reindex(columns=STRENGTH_FEATURE_NAMES).astype(float).fillna(medians)
    preds = model.predict(X)
    return np.asarray(preds, dtype=float)


def evaluate_strength_split(
    model: LGBMRegressor,
    medians: dict[str, float],
    split_df: pd.DataFrame,
) -> dict:
    baselines = evaluate_strength_baselines(split_df)
    if split_df.empty:
        return {
            "baselines": baselines,
            "lightgbm": regression_metrics(np.array([]), np.array([])),
            "beats_best_baseline_mae": None,
        }
    y_true = split_df["target_e1rm_kg"].astype(float).to_numpy()
    y_pred = predict_strength(model, medians, split_df)
    model_metrics = regression_metrics(y_true, y_pred)
    best_base = best_baseline_mae(baselines)
    beats = (
        bool(model_metrics["mae"] < best_base)
        if best_base is not None and model_metrics["mae"] is not None
        else None
    )
    return {
        "baselines": baselines,
        "lightgbm": model_metrics,
        "beats_best_baseline_mae": beats,
    }
