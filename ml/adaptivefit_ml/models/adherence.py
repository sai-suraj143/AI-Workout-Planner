from __future__ import annotations

import numpy as np
import pandas as pd
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from ..config import ADHERENCE_FEATURE_NAMES, RANDOM_SEED
from .baselines import (
    best_baseline_log_loss,
    classification_metrics,
    evaluate_adherence_baselines,
)


def build_adherence_pipeline(seed: int = RANDOM_SEED) -> Pipeline:
    return Pipeline(
        steps=[
            ("imputer", SimpleImputer(strategy="median")),
            ("scaler", StandardScaler()),
            ("clf", LogisticRegression(C=1.0, max_iter=1000, random_state=seed)),
        ]
    )


def fit_adherence_model(
    train_df: pd.DataFrame,
    seed: int = RANDOM_SEED,
) -> tuple[Pipeline, float]:
    if train_df.empty:
        raise ValueError("Cannot train adherence model on an empty training split.")
    y_train = train_df["target_completed"].astype(int).to_numpy()
    if len(np.unique(y_train)) < 2:
        raise ValueError("Adherence training split must contain both completed and abandoned classes.")
    X_train = train_df[ADHERENCE_FEATURE_NAMES].astype(float)
    pipeline = build_adherence_pipeline(seed=seed)
    pipeline.fit(X_train, y_train)
    train_positive_rate = float(np.mean(y_train))
    return pipeline, train_positive_rate


def predict_adherence_proba(pipeline: Pipeline, features_df: pd.DataFrame) -> np.ndarray:
    X = features_df.reindex(columns=ADHERENCE_FEATURE_NAMES).astype(float)
    probs = pipeline.predict_proba(X)[:, 1]
    return np.asarray(probs, dtype=float)


def evaluate_adherence_split(
    pipeline: Pipeline,
    train_positive_rate: float,
    split_df: pd.DataFrame,
) -> dict:
    baselines = evaluate_adherence_baselines(split_df, train_positive_rate=train_positive_rate)
    if split_df.empty:
        return {
            "baselines": baselines,
            "logistic_regression": classification_metrics(np.array([]), np.array([])),
            "beats_best_baseline_log_loss": None,
        }
    y_true = split_df["target_completed"].astype(int).to_numpy()
    y_prob = predict_adherence_proba(pipeline, split_df)
    model_metrics = classification_metrics(y_true, y_prob)
    best_base = best_baseline_log_loss(baselines)
    beats = (
        bool(model_metrics["log_loss"] < best_base)
        if best_base is not None and model_metrics["log_loss"] is not None
        else None
    )
    return {
        "baselines": baselines,
        "logistic_regression": model_metrics,
        "beats_best_baseline_log_loss": beats,
    }
