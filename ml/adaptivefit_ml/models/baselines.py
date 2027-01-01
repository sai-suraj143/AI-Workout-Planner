from __future__ import annotations

import math
from typing import Any

import numpy as np
import pandas as pd
from sklearn.metrics import (
    accuracy_score,
    brier_score_loss,
    f1_score,
    log_loss,
    mean_absolute_error,
    mean_squared_error,
    r2_score,
    roc_auc_score,
)


def regression_metrics(y_true: np.ndarray, y_pred: np.ndarray) -> dict[str, float | None]:
    if len(y_true) == 0:
        return {"n": 0, "mae": None, "rmse": None, "mape_pct": None, "r2": None}
    mae = float(mean_absolute_error(y_true, y_pred))
    rmse = float(math.sqrt(mean_squared_error(y_true, y_pred)))
    nonzero = np.abs(y_true) > 1e-6
    mape = float(np.mean(np.abs((y_true[nonzero] - y_pred[nonzero]) / y_true[nonzero])) * 100.0) if np.any(nonzero) else None
    r2 = float(r2_score(y_true, y_pred)) if len(y_true) >= 2 and float(np.std(y_true)) > 0 else None
    return {
        "n": int(len(y_true)),
        "mae": round(mae, 4),
        "rmse": round(rmse, 4),
        "mape_pct": round(mape, 4) if mape is not None else None,
        "r2": round(r2, 4) if r2 is not None else None,
    }


def classification_metrics(y_true: np.ndarray, y_prob: np.ndarray) -> dict[str, float | None]:
    if len(y_true) == 0:
        return {
            "n": 0,
            "accuracy": None,
            "f1": None,
            "roc_auc": None,
            "log_loss": None,
            "brier": None,
        }
    clipped = np.clip(y_prob, 1e-6, 1.0 - 1e-6)
    y_hat = (clipped >= 0.5).astype(int)
    unique_classes = np.unique(y_true)
    roc_auc = float(roc_auc_score(y_true, clipped)) if len(unique_classes) >= 2 else None
    ll = float(log_loss(y_true, clipped, labels=[0, 1]))
    brier = float(brier_score_loss(y_true, clipped))
    acc = float(accuracy_score(y_true, y_hat))
    f1 = float(f1_score(y_true, y_hat, zero_division=0))
    return {
        "n": int(len(y_true)),
        "accuracy": round(acc, 4),
        "f1": round(f1, 4),
        "roc_auc": round(roc_auc, 4) if roc_auc is not None else None,
        "log_loss": round(ll, 4),
        "brier": round(brier, 4),
    }


def predict_strength_last_value(df: pd.DataFrame) -> np.ndarray:
    return df["prev_e1rm_1"].astype(float).to_numpy()


def predict_strength_rolling_mean_3(df: pd.DataFrame) -> np.ndarray:
    return (
        df["rolling_mean_e1rm_3"]
        .fillna(df["prev_e1rm_1"])
        .astype(float)
        .to_numpy()
    )


def evaluate_strength_baselines(df: pd.DataFrame) -> dict[str, dict[str, float | None]]:
    y_true = df["target_e1rm_kg"].astype(float).to_numpy()
    return {
        "last_value": regression_metrics(y_true, predict_strength_last_value(df)),
        "rolling_mean_3": regression_metrics(y_true, predict_strength_rolling_mean_3(df)),
    }


def evaluate_adherence_baselines(
    df: pd.DataFrame,
    train_positive_rate: float,
) -> dict[str, dict[str, float | None]]:
    y_true = df["target_completed"].astype(int).to_numpy()
    global_pred = np.full(len(df), fill_value=train_positive_rate, dtype=float)
    prior_rate_pred = (
        df["prior_adherence_rate"]
        .fillna(train_positive_rate)
        .astype(float)
        .to_numpy()
    )
    return {
        "global_rate": classification_metrics(y_true, global_pred),
        "prior_user_rate": classification_metrics(y_true, prior_rate_pred),
    }


def best_baseline_mae(baseline_report: dict[str, dict[str, Any]]) -> float | None:
    maes = [m["mae"] for m in baseline_report.values() if isinstance(m.get("mae"), (int, float))]
    return min(maes) if maes else None


def best_baseline_log_loss(baseline_report: dict[str, dict[str, Any]]) -> float | None:
    losses = [
        m["log_loss"]
        for m in baseline_report.values()
        if isinstance(m.get("log_loss"), (int, float))
    ]
    return min(losses) if losses else None
