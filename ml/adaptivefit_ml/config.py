from pathlib import Path

ML_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_ARTIFACTS_DIR = ML_ROOT / "artifacts"
DEFAULT_EXPORT_PATH = ML_ROOT / "data" / "consented_export.json"

EXPORT_SCHEMA_VERSION = "ml-export-v1"
SHADOW_MODE_ONLY = True

# Mirrors server/src/services/coaching/coaching.config.ts
ONE_REP_MAX_DIVISOR = 30.0
MIN_REPS_FOR_1RM = 1
MAX_REPS_FOR_1RM = 10

EXPERIENCE_LEVEL_MAP = {
    "beginner": 0.0,
    "intermediate": 1.0,
    "advanced": 2.0,
}

STRENGTH_FEATURE_NAMES = [
    "prev_e1rm_1",
    "prev_e1rm_2",
    "prev_e1rm_3",
    "rolling_mean_e1rm_3",
    "rolling_mean_e1rm_6",
    "rolling_max_e1rm_6",
    "rolling_std_e1rm_6",
    "e1rm_slope_per_week",
    "prev_weight_kg",
    "prev_reps",
    "prev_rpe",
    "prev_completed_sets",
    "prev_volume_kg",
    "prev_pain_reported",
    "prior_pain_rate",
    "exercise_session_count",
    "days_since_last_exercise_session",
    "total_prior_sessions_30d",
    "experience_level_code",
    "goal_strength",
    "planned_reps",
    "planned_sets",
]

ADHERENCE_FEATURE_NAMES = [
    "prior_total_sessions",
    "prior_completed_sessions",
    "prior_adherence_rate",
    "prior_adherence_rate_7d",
    "prior_adherence_rate_28d",
    "prior_consecutive_completed",
    "prior_consecutive_missed",
    "days_since_last_session",
    "days_since_last_completed",
    "prior_pain_rate_28d",
    "prior_skip_rate_28d",
    "prior_avg_duration_ratio",
    "day_of_week",
    "planned_duration_min",
    "available_days_count",
    "experience_level_code",
    "has_current_injury",
]

DEFAULT_HOLDOUT_USER_FRACTION = 0.2
DEFAULT_TIME_TEST_FRACTION = 0.25
RANDOM_SEED = 42
