from __future__ import annotations

import math
from datetime import datetime
from typing import Any, Optional

import numpy as np
import pandas as pd

from .config import (
    ADHERENCE_FEATURE_NAMES,
    EXPERIENCE_LEVEL_MAP,
    MAX_REPS_FOR_1RM,
    MIN_REPS_FOR_1RM,
    ONE_REP_MAX_DIVISOR,
    STRENGTH_FEATURE_NAMES,
)
from .leakage import assert_strictly_before, parse_utc
from .schema import ExportExerciseLog, ExportProfile, ExportWorkoutLog, TrainingExportPayload


def epley_1rm(weight_kg: Optional[float], reps: Optional[float]) -> Optional[float]:
    """Epley 1RM estimate for integer sets of 1..10 reps matching server coaching rules."""
    if weight_kg is None or reps is None:
        return None
    if not math.isfinite(weight_kg) or weight_kg <= 0:
        return None
    if not math.isfinite(reps) or int(reps) != reps:
        return None
    int_reps = int(reps)
    if int_reps < MIN_REPS_FOR_1RM or int_reps > MAX_REPS_FOR_1RM:
        return None
    return round(weight_kg * (1.0 + int_reps / ONE_REP_MAX_DIVISOR), 4)


def prediction_time_of_log(log: ExportWorkoutLog) -> datetime:
    """When predicting before a workout is performed, anchor at startedAt (or workoutDate)."""
    return parse_utc(log.startedAt or log.workoutDate)


def available_time_of_log(log: ExportWorkoutLog) -> datetime:
    """
    A past workout's outcome is only known once it finishes (completedAt).
    If completedAt is missing, fall back conservatively to startedAt.
    """
    return parse_utc(log.completedAt or log.startedAt or log.workoutDate)


def _best_exercise_stats(
    exercise: ExportExerciseLog,
    cutoff: Optional[datetime] = None,
) -> dict[str, Optional[float]]:
    best_e1rm: Optional[float] = None
    best_weight: Optional[float] = None
    best_reps: Optional[float] = None
    rpes: list[float] = []
    volume = 0.0
    completed_sets = 0

    for s in exercise.sets:
        if not s.completed:
            continue
        if cutoff is not None and s.loggedAt is not None:
            if parse_utc(s.loggedAt) >= cutoff:
                continue
        completed_sets += 1
        w = s.weightKg if (s.weightKg is not None and s.weightKg >= 0) else None
        r = s.actualReps if (s.actualReps is not None and s.actualReps >= 0) else None
        if w is not None and r is not None:
            volume += w * r
        est = epley_1rm(w, r)
        if est is not None and (best_e1rm is None or est > best_e1rm):
            best_e1rm = est
            best_weight = w
            best_reps = r
        elif best_weight is None and w is not None and w > 0:
            best_weight = w
            best_reps = r
        if s.rpe is not None and math.isfinite(s.rpe):
            rpes.append(s.rpe)

    return {
        "best_e1rm": best_e1rm,
        "best_weight": best_weight,
        "best_reps": best_reps,
        "mean_rpe": float(np.mean(rpes)) if rpes else None,
        "completed_sets": float(completed_sets),
        "volume_kg": volume if volume > 0 else None,
    }


def _linear_slope_per_week(points: list[tuple[datetime, float]]) -> Optional[float]:
    if len(points) < 2:
        return None
    t0 = points[0][0]
    xs = np.array([(t - t0).total_seconds() / (7.0 * 86400.0) for t, _ in points], dtype=float)
    ys = np.array([y for _, y in points], dtype=float)
    if float(np.max(xs) - np.min(xs)) <= 1e-6:
        return None
    slope, _intercept = np.polyfit(xs, ys, 1)
    return float(slope) if math.isfinite(float(slope)) else None


def _experience_code(profile: Optional[ExportProfile]) -> float:
    if profile is None:
        return 0.0
    return EXPERIENCE_LEVEL_MAP.get(profile.experienceLevel, 0.0)


def _has_injury_flag(profile: Optional[ExportProfile]) -> float:
    if profile is None or profile.hasCurrentInjury is None:
        return 0.0
    return 1.0 if profile.hasCurrentInjury else 0.0


def build_strength_features(
    history_logs: list[ExportWorkoutLog],
    profile: Optional[ExportProfile],
    target_exercise_key: str,
    prediction_date: datetime,
    planned_reps: Optional[float] = None,
    planned_sets: Optional[float] = None,
) -> dict[str, Optional[float]]:
    """
    Computes strength-forecast features using ONLY logs strictly before prediction_date.
    """
    cutoff = parse_utc(prediction_date)

    eligible_logs = [
        log
        for log in history_logs
        if log.status in ("completed", "abandoned") and available_time_of_log(log) < cutoff
    ]
    assert_strictly_before(
        [available_time_of_log(log) for log in eligible_logs],
        cutoff,
        context="strength_features.eligible_logs",
    )

    total_prior_sessions_30d = sum(
        1
        for log in eligible_logs
        if log.status == "completed"
        and (cutoff - available_time_of_log(log)).total_seconds() <= 30.0 * 86400.0
    )

    exercise_history: list[tuple[datetime, ExportExerciseLog, dict[str, Optional[float]]]] = []
    for log in sorted(eligible_logs, key=available_time_of_log):
        avail_ts = available_time_of_log(log)
        for ex in log.exercises:
            if ex.exerciseKey != target_exercise_key:
                continue
            stats = _best_exercise_stats(ex, cutoff=cutoff)
            exercise_history.append((avail_ts, ex, stats))

    e1rm_points = [
        (ts, stats["best_e1rm"])
        for ts, _ex, stats in exercise_history
        if stats["best_e1rm"] is not None
    ]
    e1rm_values = [val for _, val in e1rm_points]
    pain_flags = [
        1.0 if (ex.painReported is True or ex.skipReason == "pain") else 0.0
        for _ts, ex, _stats in exercise_history
    ]

    last_ts = exercise_history[-1][0] if exercise_history else None
    last_ex = exercise_history[-1][1] if exercise_history else None
    last_stats = exercise_history[-1][2] if exercise_history else None

    prev_e1rm_1 = e1rm_values[-1] if len(e1rm_values) >= 1 else None
    prev_e1rm_2 = e1rm_values[-2] if len(e1rm_values) >= 2 else None
    prev_e1rm_3 = e1rm_values[-3] if len(e1rm_values) >= 3 else None

    last_3 = e1rm_values[-3:]
    last_6 = e1rm_values[-6:]
    last_6_points = e1rm_points[-6:]

    features: dict[str, Optional[float]] = {
        "prev_e1rm_1": prev_e1rm_1,
        "prev_e1rm_2": prev_e1rm_2,
        "prev_e1rm_3": prev_e1rm_3,
        "rolling_mean_e1rm_3": float(np.mean(last_3)) if last_3 else None,
        "rolling_mean_e1rm_6": float(np.mean(last_6)) if last_6 else None,
        "rolling_max_e1rm_6": float(np.max(last_6)) if last_6 else None,
        "rolling_std_e1rm_6": float(np.std(last_6, ddof=0)) if len(last_6) >= 2 else 0.0 if len(last_6) == 1 else None,
        "e1rm_slope_per_week": _linear_slope_per_week(last_6_points),
        "prev_weight_kg": last_stats["best_weight"] if last_stats else None,
        "prev_reps": last_stats["best_reps"] if last_stats else None,
        "prev_rpe": last_stats["mean_rpe"] if last_stats else None,
        "prev_completed_sets": last_stats["completed_sets"] if last_stats else None,
        "prev_volume_kg": last_stats["volume_kg"] if last_stats else None,
        "prev_pain_reported": (
            1.0
            if last_ex is not None and (last_ex.painReported is True or last_ex.skipReason == "pain")
            else 0.0
        ),
        "prior_pain_rate": float(np.mean(pain_flags)) if pain_flags else 0.0,
        "exercise_session_count": float(len(exercise_history)),
        "days_since_last_exercise_session": (
            max(0.0, (cutoff - last_ts).total_seconds() / 86400.0) if last_ts is not None else None
        ),
        "total_prior_sessions_30d": float(total_prior_sessions_30d),
        "experience_level_code": _experience_code(profile),
        "goal_strength": 1.0 if (profile is not None and profile.goal == "strength") else 0.0,
        "planned_reps": float(planned_reps) if planned_reps is not None else None,
        "planned_sets": float(planned_sets) if planned_sets is not None else None,
    }
    return {name: features[name] for name in STRENGTH_FEATURE_NAMES}


def build_adherence_features(
    history_logs: list[ExportWorkoutLog],
    profile: Optional[ExportProfile],
    prediction_date: datetime,
    day_of_week: Optional[int] = None,
    planned_duration_min: Optional[float] = None,
) -> dict[str, Optional[float]]:
    """
    Computes adherence features using ONLY logs strictly before prediction_date.
    """
    cutoff = parse_utc(prediction_date)

    eligible_logs = sorted(
        [
            log
            for log in history_logs
            if log.status in ("completed", "abandoned") and available_time_of_log(log) < cutoff
        ],
        key=available_time_of_log,
    )
    assert_strictly_before(
        [available_time_of_log(log) for log in eligible_logs],
        cutoff,
        context="adherence_features.eligible_logs",
    )

    total = len(eligible_logs)
    completed_logs = [log for log in eligible_logs if log.status == "completed"]
    completed_count = len(completed_logs)

    logs_7d = [
        log
        for log in eligible_logs
        if (cutoff - available_time_of_log(log)).total_seconds() <= 7.0 * 86400.0
    ]
    logs_28d = [
        log
        for log in eligible_logs
        if (cutoff - available_time_of_log(log)).total_seconds() <= 28.0 * 86400.0
    ]

    consec_completed = 0
    for log in reversed(eligible_logs):
        if log.status == "completed":
            consec_completed += 1
        else:
            break

    consec_missed = 0
    for log in reversed(eligible_logs):
        if log.status == "abandoned":
            consec_missed += 1
        else:
            break

    pain_events_28d = 0
    skip_events_28d = 0
    exercise_events_28d = 0
    for log in logs_28d:
        for ex in log.exercises:
            exercise_events_28d += 1
            if ex.painReported is True or ex.skipReason == "pain":
                pain_events_28d += 1
            if ex.skipped:
                skip_events_28d += 1

    duration_ratios = [
        min(2.0, log.actualDuration / log.plannedDuration)
        for log in completed_logs
        if log.plannedDuration > 0 and log.actualDuration >= 0
    ]

    last_log_ts = available_time_of_log(eligible_logs[-1]) if eligible_logs else None
    last_completed_ts = available_time_of_log(completed_logs[-1]) if completed_logs else None

    features: dict[str, Optional[float]] = {
        "prior_total_sessions": float(total),
        "prior_completed_sessions": float(completed_count),
        "prior_adherence_rate": (completed_count / total) if total > 0 else None,
        "prior_adherence_rate_7d": (
            sum(1 for l in logs_7d if l.status == "completed") / len(logs_7d)
            if logs_7d
            else None
        ),
        "prior_adherence_rate_28d": (
            sum(1 for l in logs_28d if l.status == "completed") / len(logs_28d)
            if logs_28d
            else None
        ),
        "prior_consecutive_completed": float(consec_completed),
        "prior_consecutive_missed": float(consec_missed),
        "days_since_last_session": (
            max(0.0, (cutoff - last_log_ts).total_seconds() / 86400.0)
            if last_log_ts is not None
            else None
        ),
        "days_since_last_completed": (
            max(0.0, (cutoff - last_completed_ts).total_seconds() / 86400.0)
            if last_completed_ts is not None
            else None
        ),
        "prior_pain_rate_28d": (
            pain_events_28d / exercise_events_28d if exercise_events_28d > 0 else 0.0
        ),
        "prior_skip_rate_28d": (
            skip_events_28d / exercise_events_28d if exercise_events_28d > 0 else 0.0
        ),
        "prior_avg_duration_ratio": float(np.mean(duration_ratios)) if duration_ratios else None,
        "day_of_week": float(day_of_week if day_of_week is not None else cutoff.weekday()),
        "planned_duration_min": (
            float(planned_duration_min)
            if planned_duration_min is not None
            else float(profile.sessionDuration)
            if profile is not None
            else None
        ),
        "available_days_count": float(profile.availableDaysCount) if profile is not None else 3.0,
        "experience_level_code": _experience_code(profile),
        "has_current_injury": _has_injury_flag(profile),
    }
    return {name: features[name] for name in ADHERENCE_FEATURE_NAMES}


def build_strength_dataset(payload: TrainingExportPayload) -> pd.DataFrame:
    """
    Produces one row per (user, exerciseKey, session) that has at least 1 prior
    e1RM observation strictly before prediction_date and a valid target e1RM.
    """
    rows: list[dict[str, Any]] = []

    for user in payload.users:
        logs = sorted(user.workoutLogs, key=prediction_time_of_log)
        for target_log in logs:
            if target_log.status != "completed":
                continue
            pred_date = prediction_time_of_log(target_log)
            for ex in target_log.exercises:
                if not ex.exerciseKey or ex.skipped:
                    continue
                target_stats = _best_exercise_stats(ex)
                target_e1rm = target_stats["best_e1rm"]
                if target_e1rm is None:
                    continue

                feats = build_strength_features(
                    history_logs=logs,
                    profile=user.profile,
                    target_exercise_key=ex.exerciseKey,
                    prediction_date=pred_date,
                    planned_reps=ex.plannedReps,
                    planned_sets=ex.plannedSets,
                )
                if feats["prev_e1rm_1"] is None:
                    continue

                rows.append(
                    {
                        "pseudo_user_id": user.pseudoUserId,
                        "exercise_key": ex.exerciseKey,
                        "prediction_date": pred_date,
                        "target_e1rm_kg": float(target_e1rm),
                        **feats,
                    }
                )

    columns = [
        "pseudo_user_id",
        "exercise_key",
        "prediction_date",
        "target_e1rm_kg",
        *STRENGTH_FEATURE_NAMES,
    ]
    return pd.DataFrame(rows, columns=columns)


def build_adherence_dataset(payload: TrainingExportPayload) -> pd.DataFrame:
    """
    Produces one row per completed/abandoned workout session, using only logs
    strictly before that session's startedAt/prediction_date.
    """
    rows: list[dict[str, Any]] = []

    for user in payload.users:
        logs = sorted(user.workoutLogs, key=prediction_time_of_log)
        for target_log in logs:
            if target_log.status not in ("completed", "abandoned"):
                continue
            pred_date = prediction_time_of_log(target_log)
            feats = build_adherence_features(
                history_logs=logs,
                profile=user.profile,
                prediction_date=pred_date,
                day_of_week=target_log.dayIndex,
                planned_duration_min=target_log.plannedDuration,
            )
            rows.append(
                {
                    "pseudo_user_id": user.pseudoUserId,
                    "prediction_date": pred_date,
                    "target_completed": 1 if target_log.status == "completed" else 0,
                    **feats,
                }
            )

    columns = [
        "pseudo_user_id",
        "prediction_date",
        "target_completed",
        *ADHERENCE_FEATURE_NAMES,
    ]
    return pd.DataFrame(rows, columns=columns)
