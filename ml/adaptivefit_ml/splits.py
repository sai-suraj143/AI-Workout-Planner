from __future__ import annotations

import hashlib
from dataclasses import dataclass

import pandas as pd

from .config import DEFAULT_HOLDOUT_USER_FRACTION, DEFAULT_TIME_TEST_FRACTION
from .leakage import assert_disjoint_users, assert_strict_time_split


@dataclass(frozen=True)
class EvaluationSplits:
    train: pd.DataFrame
    time_test: pd.DataFrame
    held_out_users: pd.DataFrame
    time_cutoff_iso: str | None
    holdout_user_ids: list[str]
    train_user_ids: list[str]


def _stable_user_rank(user_id: str, seed: int) -> str:
    return hashlib.sha256(f"{seed}:{user_id}".encode("utf-8")).hexdigest()


def make_time_and_user_splits(
    df: pd.DataFrame,
    holdout_user_fraction: float = DEFAULT_HOLDOUT_USER_FRACTION,
    time_test_fraction: float = DEFAULT_TIME_TEST_FRACTION,
    seed: int = 42,
) -> EvaluationSplits:
    """
    1. Holds out a deterministic subset of pseudonymous users completely unseen during training.
    2. Splits the remaining users strictly by prediction_date so max(train) < min(time_test).
    """
    if df.empty:
        return EvaluationSplits(
            train=df.copy(),
            time_test=df.copy(),
            held_out_users=df.copy(),
            time_cutoff_iso=None,
            holdout_user_ids=[],
            train_user_ids=[],
        )

    unique_users = sorted(df["pseudo_user_id"].unique().tolist(), key=lambda u: _stable_user_rank(u, seed))
    if len(unique_users) >= 3 and holdout_user_fraction > 0:
        n_holdout = max(1, int(round(len(unique_users) * holdout_user_fraction)))
        n_holdout = min(n_holdout, len(unique_users) - 2)
    else:
        n_holdout = 0

    holdout_user_ids = sorted(unique_users[:n_holdout])
    train_user_ids = sorted(unique_users[n_holdout:])

    assert_disjoint_users(train_user_ids, holdout_user_ids)

    held_out_df = df[df["pseudo_user_id"].isin(holdout_user_ids)].sort_values("prediction_date").reset_index(drop=True)
    dev_df = df[df["pseudo_user_id"].isin(train_user_ids)].sort_values("prediction_date").reset_index(drop=True)

    if len(dev_df) < 4:
        return EvaluationSplits(
            train=dev_df,
            time_test=dev_df.iloc[0:0].copy(),
            held_out_users=held_out_df,
            time_cutoff_iso=None,
            holdout_user_ids=holdout_user_ids,
            train_user_ids=train_user_ids,
        )

    split_idx = max(1, int(round(len(dev_df) * (1.0 - time_test_fraction))))
    split_idx = min(split_idx, len(dev_df) - 1)
    cutoff_ts = dev_df.iloc[split_idx]["prediction_date"]

    train_df = dev_df[dev_df["prediction_date"] < cutoff_ts].reset_index(drop=True)
    time_test_df = dev_df[dev_df["prediction_date"] >= cutoff_ts].reset_index(drop=True)

    # Guard against all timestamps tying at cutoff_ts.
    if train_df.empty and not time_test_df.empty:
        unique_ts = sorted(dev_df["prediction_date"].unique())
        if len(unique_ts) >= 2:
            alt_cutoff = unique_ts[max(1, len(unique_ts) // 2)]
            cutoff_ts = alt_cutoff
            train_df = dev_df[dev_df["prediction_date"] < cutoff_ts].reset_index(drop=True)
            time_test_df = dev_df[dev_df["prediction_date"] >= cutoff_ts].reset_index(drop=True)

    assert_strict_time_split(train_df["prediction_date"], time_test_df["prediction_date"])

    return EvaluationSplits(
        train=train_df,
        time_test=time_test_df,
        held_out_users=held_out_df,
        time_cutoff_iso=pd.Timestamp(cutoff_ts).isoformat() if not time_test_df.empty else None,
        holdout_user_ids=holdout_user_ids,
        train_user_ids=train_user_ids,
    )
