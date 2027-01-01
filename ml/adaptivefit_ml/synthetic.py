from __future__ import annotations

import hashlib
from datetime import datetime, timedelta, timezone

import numpy as np

from .config import EXPORT_SCHEMA_VERSION
from .schema import TrainingExportPayload


def _pseudo(label: str) -> str:
    return hashlib.sha256(label.encode("utf-8")).hexdigest()[:32]


def generate_synthetic_export(
    n_users: int = 24,
    sessions_per_user: int = 20,
    seed: int = 42,
) -> TrainingExportPayload:
    """
    Generates a deterministic, fully synthetic ml-export-v1 dataset with realistic
    progression and adherence dynamics for testing, anti-leakage checks, and local dry runs.
    Contains zero real user data.
    """
    rng = np.random.default_rng(seed)
    start_anchor = datetime(2026, 1, 5, 7, 0, tzinfo=timezone.utc)
    levels = ["beginner", "intermediate", "advanced"]
    goals = ["strength", "general_fitness", "endurance", "weight_management"]
    exercises = ["barbell_bench_press", "barbell_squat", "barbell_deadlift"]

    users = []
    total_logs = 0

    for u_idx in range(n_users):
        pseudo_user_id = _pseudo(f"synthetic-user:{seed}:{u_idx}")
        level = levels[u_idx % len(levels)]
        goal = goals[u_idx % len(goals)]
        has_injury = bool(rng.random() < 0.2)
        base_adherence = float(np.clip(rng.normal(0.78 - (0.12 if has_injury else 0.0), 0.12), 0.35, 0.96))
        weekly_gain = {"beginner": 1.4, "intermediate": 0.8, "advanced": 0.4}[level]
        base_weights = {
            "barbell_bench_press": float(rng.uniform(40, 85)),
            "barbell_squat": float(rng.uniform(55, 115)),
            "barbell_deadlift": float(rng.uniform(70, 140)),
        }
        user_start = start_anchor + timedelta(days=int(rng.integers(0, 7)))
        logs = []
        recent_completed = True
        fatigue_streak = 0

        for s_idx in range(sessions_per_user):
            day_offset = s_idx * 3 + int(rng.integers(0, 2))
            started_at = user_start + timedelta(days=day_offset, hours=int(rng.integers(0, 6)))
            completed_at = started_at + timedelta(minutes=int(rng.integers(38, 62)))

            p_complete = base_adherence + (0.08 if recent_completed else -0.14) - (0.04 * fatigue_streak)
            p_complete = float(np.clip(p_complete, 0.15, 0.97))
            is_completed = bool(rng.random() < p_complete)
            recent_completed = is_completed
            status = "completed" if is_completed else "abandoned"
            planned_dur = 45.0
            actual_dur = float(rng.integers(35, 58)) if is_completed else float(rng.integers(5, 22))

            ex_logs = []
            for ex_key in exercises:
                progression = weekly_gain * (day_offset / 7.0)
                ex_base = base_weights[ex_key] + progression
                pain = bool(rng.random() < (0.09 if has_injury else 0.03))
                if pain:
                    ex_base *= 0.94
                reps = int(rng.integers(5, 9))
                weight = round(max(10.0, ex_base + float(rng.normal(0.0, 1.5))), 1)
                rpe = float(np.clip(round((7.5 + float(rng.normal(0.0, 0.8))) * 2) / 2, 5.5, 10.0))

                sets = []
                if is_completed and not pain:
                    for set_no in range(1, 4):
                        set_logged = started_at + timedelta(minutes=8 * set_no)
                        sets.append(
                            {
                                "setNumber": set_no,
                                "targetReps": 6,
                                "targetWeightKg": weight,
                                "actualReps": max(1, min(10, reps - (1 if set_no == 3 and rng.random() < 0.25 else 0))),
                                "weightKg": weight,
                                "rpe": rpe,
                                "completed": True,
                                "loggedAt": set_logged.isoformat(),
                            }
                        )
                ex_logs.append(
                    {
                        "exerciseKey": ex_key,
                        "plannedSets": 3,
                        "plannedReps": 6,
                        "actualSets": len(sets),
                        "actualReps": sets[-1]["actualReps"] if sets else None,
                        "completed": is_completed and not pain,
                        "skipped": bool(pain or not is_completed),
                        "skipReason": "pain" if pain else (None if is_completed else "no_time"),
                        "painReported": pain,
                        "sets": sets,
                    }
                )

            fatigue_streak = fatigue_streak + 1 if (is_completed and rng.random() < 0.2) else 0

            logs.append(
                {
                    "pseudoLogId": _pseudo(f"log:{u_idx}:{s_idx}"),
                    "pseudoPlanId": _pseudo(f"plan:{u_idx}"),
                    "dayIndex": int(started_at.weekday()),
                    "workoutDate": started_at.isoformat(),
                    "startedAt": started_at.isoformat(),
                    "completedAt": completed_at.isoformat(),
                    "plannedDuration": planned_dur,
                    "actualDuration": actual_dur,
                    "status": status,
                    "exercises": ex_logs,
                }
            )
            total_logs += 1

        users.append(
            {
                "pseudoUserId": pseudo_user_id,
                "consentVersion": "2026-12-27",
                "consentedAt": user_start.isoformat(),
                "profile": {
                    "goal": goal,
                    "experienceLevel": level,
                    "trainingLocation": "gym",
                    "equipmentCount": 5,
                    "availableDaysCount": 3,
                    "sessionDuration": 45.0,
                    "sport": "none",
                    "hasCurrentInjury": has_injury,
                    "injuryAreas": ["shoulder"] if has_injury else [],
                    "injuryRedFlagSymptoms": False,
                    "createdAt": user_start.isoformat(),
                    "updatedAt": user_start.isoformat(),
                },
                "plans": [],
                "workoutLogs": logs,
                "coachingRecommendations": [],
            }
        )

    return TrainingExportPayload(
        schemaVersion=EXPORT_SCHEMA_VERSION,
        modelTrainingConsentVersion="2026-12-27",
        exportedAt=start_anchor.isoformat(),
        pseudonymizationMethod="hmac-sha256-domain-separated",
        userCount=len(users),
        workoutLogCount=total_logs,
        recommendationCount=0,
        users=users,
    )
