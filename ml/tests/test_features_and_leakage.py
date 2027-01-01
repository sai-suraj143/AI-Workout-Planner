from __future__ import annotations

import copy
from datetime import datetime, timedelta, timezone

import pytest

from adaptivefit_ml.features import (
    build_adherence_dataset,
    build_adherence_features,
    build_strength_dataset,
    build_strength_features,
    epley_1rm,
    prediction_time_of_log,
)
from adaptivefit_ml.leakage import (
    FutureDataLeakageError,
    assert_disjoint_users,
    assert_strict_time_split,
    assert_strictly_before,
)
from adaptivefit_ml.synthetic import generate_synthetic_export


def test_epley_matches_coaching_bounds() -> None:
    assert epley_1rm(100, 1) == pytest.approx(103.3333, rel=1e-4)
    assert epley_1rm(100, 10) == pytest.approx(133.3333, rel=1e-4)
    assert epley_1rm(100, 11) is None
    assert epley_1rm(100, 0) is None
    assert epley_1rm(0, 5) is None
    assert epley_1rm(100, 5.5) is None


def test_assert_strictly_before_raises_on_same_or_future_timestamp() -> None:
    cutoff = datetime(2026, 3, 10, 12, 0, tzinfo=timezone.utc)
    past = cutoff - timedelta(seconds=1)
    assert_strictly_before([past], cutoff)

    with pytest.raises(FutureDataLeakageError):
        assert_strictly_before([cutoff], cutoff)

    with pytest.raises(FutureDataLeakageError):
        assert_strictly_before([cutoff + timedelta(minutes=1)], cutoff)


def test_strength_features_invariant_to_future_and_target_mutation() -> None:
    payload = generate_synthetic_export(n_users=2, sessions_per_user=12, seed=7)
    user = payload.users[0]
    target_log = user.workoutLogs[6]
    cutoff = prediction_time_of_log(target_log)
    ex_key = "barbell_bench_press"

    baseline_features = build_strength_features(
        history_logs=user.workoutLogs,
        profile=user.profile,
        target_exercise_key=ex_key,
        prediction_date=cutoff,
        planned_reps=6,
        planned_sets=3,
    )

    mutated_logs = copy.deepcopy(user.workoutLogs)
    # Wildly mutate target session AND every future session.
    for log in mutated_logs[6:]:
        log.status = "abandoned" if log.status == "completed" else "completed"
        log.actualDuration = 999.0
        for ex in log.exercises:
            ex.painReported = True
            ex.skipReason = "pain"
            for s in ex.sets:
                s.weightKg = 500.0
                s.actualReps = 10
                s.rpe = 10.0

    # Append a brand new future workout strictly after cutoff.
    extra_future = copy.deepcopy(user.workoutLogs[-1])
    extra_future.pseudoLogId = "future-extra-log"
    extra_future.startedAt = (cutoff + timedelta(days=30)).isoformat()
    extra_future.completedAt = (cutoff + timedelta(days=30, hours=1)).isoformat()
    for ex in extra_future.exercises:
        for s in ex.sets:
            s.weightKg = 450.0
            s.actualReps = 8
    mutated_logs.append(extra_future)

    mutated_features = build_strength_features(
        history_logs=mutated_logs,
        profile=user.profile,
        target_exercise_key=ex_key,
        prediction_date=cutoff,
        planned_reps=6,
        planned_sets=3,
    )

    assert mutated_features == baseline_features


def test_adherence_features_invariant_to_future_and_target_mutation() -> None:
    payload = generate_synthetic_export(n_users=2, sessions_per_user=12, seed=11)
    user = payload.users[0]
    target_log = user.workoutLogs[5]
    cutoff = prediction_time_of_log(target_log)

    baseline_features = build_adherence_features(
        history_logs=user.workoutLogs,
        profile=user.profile,
        prediction_date=cutoff,
        day_of_week=target_log.dayIndex,
        planned_duration_min=target_log.plannedDuration,
    )

    mutated_logs = copy.deepcopy(user.workoutLogs)
    for log in mutated_logs[5:]:
        log.status = "abandoned" if log.status == "completed" else "completed"
        log.actualDuration = 1.0
        for ex in log.exercises:
            ex.skipped = True
            ex.painReported = True

    mutated_features = build_adherence_features(
        history_logs=mutated_logs,
        profile=user.profile,
        prediction_date=cutoff,
        day_of_week=target_log.dayIndex,
        planned_duration_min=target_log.plannedDuration,
    )

    assert mutated_features == baseline_features


def test_datasets_never_leak_future_row_into_past_features() -> None:
    payload = generate_synthetic_export(n_users=3, sessions_per_user=10, seed=13)
    strength_before = build_strength_dataset(payload)
    adherence_before = build_adherence_dataset(payload)

    # Pick a cutoff in the middle of the dataset and mutate all later logs.
    mid_date = strength_before["prediction_date"].sort_values().iloc[len(strength_before) // 2]
    mutated = copy.deepcopy(payload)
    for user in mutated.users:
        for log in user.workoutLogs:
            if prediction_time_of_log(log) >= mid_date:
                log.status = "completed"
                for ex in log.exercises:
                    ex.painReported = True
                    ex.skipped = False
                    for s in ex.sets:
                        s.weightKg = 400.0
                        s.actualReps = 10
                        s.rpe = 9.5

    strength_after = build_strength_dataset(mutated)
    adherence_after = build_adherence_dataset(mutated)

    feat_cols_s = [c for c in strength_before.columns if c not in ("target_e1rm_kg",)]
    early_s_before = (
        strength_before[strength_before["prediction_date"] < mid_date]
        .sort_values(["pseudo_user_id", "exercise_key", "prediction_date"])
        .reset_index(drop=True)[feat_cols_s]
    )
    early_s_after = (
        strength_after[strength_after["prediction_date"] < mid_date]
        .sort_values(["pseudo_user_id", "exercise_key", "prediction_date"])
        .reset_index(drop=True)[feat_cols_s]
    )
    assert early_s_before.equals(early_s_after)

    feat_cols_a = [c for c in adherence_before.columns if c not in ("target_completed",)]
    early_a_before = (
        adherence_before[adherence_before["prediction_date"] < mid_date]
        .sort_values(["pseudo_user_id", "prediction_date"])
        .reset_index(drop=True)[feat_cols_a]
    )
    early_a_after = (
        adherence_after[adherence_after["prediction_date"] < mid_date]
        .sort_values(["pseudo_user_id", "prediction_date"])
        .reset_index(drop=True)[feat_cols_a]
    )
    assert early_a_before.equals(early_a_after)


def test_overlapping_in_progress_log_excluded_until_completed() -> None:
    payload = generate_synthetic_export(n_users=1, sessions_per_user=4, seed=19)
    user = payload.users[0]
    target_log = user.workoutLogs[2]
    cutoff = prediction_time_of_log(target_log)

    # Set prior log completedAt AFTER cutoff (still ongoing when target starts)
    prior_log = copy.deepcopy(user.workoutLogs[1])
    prior_log.completedAt = (cutoff + timedelta(minutes=30)).isoformat()
    logs = [user.workoutLogs[0], prior_log, target_log]

    feats = build_strength_features(
        history_logs=logs,
        profile=user.profile,
        target_exercise_key="barbell_bench_press",
        prediction_date=cutoff,
    )
    # Only log[0] finished before cutoff; log[1] finished after cutoff so must be excluded.
    assert feats["exercise_session_count"] <= 1.0


def test_split_guards_catch_overlap() -> None:
    t0 = datetime(2026, 2, 1, tzinfo=timezone.utc)
    t1 = datetime(2026, 2, 2, tzinfo=timezone.utc)
    with pytest.raises(FutureDataLeakageError):
        assert_strict_time_split([t1], [t0])
    with pytest.raises(FutureDataLeakageError):
        assert_disjoint_users(["u1", "u2"], ["u2", "u3"])
