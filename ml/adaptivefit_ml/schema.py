from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator


class ExportSet(BaseModel):
    model_config = ConfigDict(extra="ignore")

    setNumber: int
    targetReps: Optional[float] = None
    targetWeightKg: Optional[float] = None
    actualReps: Optional[float] = None
    weightKg: Optional[float] = None
    durationSeconds: Optional[float] = None
    rpe: Optional[float] = None
    completed: bool = False
    loggedAt: Optional[str] = None


class ExportExerciseLog(BaseModel):
    model_config = ConfigDict(extra="ignore")

    exerciseKey: Optional[str] = None
    plannedSets: Optional[int] = None
    plannedReps: Optional[int] = None
    plannedDuration: Optional[int] = None
    actualSets: Optional[int] = None
    actualReps: Optional[int] = None
    actualDuration: Optional[int] = None
    completed: bool = False
    skipped: bool = False
    skipReason: Optional[str] = None
    painReported: Optional[bool] = None
    sets: list[ExportSet] = Field(default_factory=list)


class ExportWorkoutLog(BaseModel):
    model_config = ConfigDict(extra="ignore")

    pseudoLogId: str
    pseudoPlanId: str
    dayIndex: int = Field(ge=0, le=6)
    workoutDate: str
    startedAt: str
    completedAt: Optional[str] = None
    plannedDuration: float = Field(ge=0)
    actualDuration: float = Field(ge=0)
    status: Literal["in_progress", "completed", "abandoned"]
    exercises: list[ExportExerciseLog] = Field(default_factory=list)


class ExportProfile(BaseModel):
    model_config = ConfigDict(extra="ignore")

    goal: str = "general_fitness"
    experienceLevel: str = "beginner"
    trainingLocation: str = "home"
    equipmentCount: int = 0
    availableDaysCount: int = 3
    sessionDuration: float = 45.0
    sport: str = "none"
    hasCurrentInjury: Optional[bool] = None
    injuryAreas: list[str] = Field(default_factory=list)
    injuryRedFlagSymptoms: Optional[bool] = None
    createdAt: Optional[str] = None
    updatedAt: Optional[str] = None


class ExportUserRecord(BaseModel):
    model_config = ConfigDict(extra="ignore")

    pseudoUserId: str
    consentVersion: str
    consentedAt: str
    profile: Optional[ExportProfile] = None
    plans: list[dict] = Field(default_factory=list)
    workoutLogs: list[ExportWorkoutLog] = Field(default_factory=list)
    coachingRecommendations: list[dict] = Field(default_factory=list)

    @field_validator("pseudoUserId")
    @classmethod
    def no_email_in_pseudo_id(cls, value: str) -> str:
        if "@" in value:
            raise ValueError("pseudoUserId must not look like an email address")
        return value


class TrainingExportPayload(BaseModel):
    model_config = ConfigDict(extra="ignore")

    schemaVersion: Literal["ml-export-v1"]
    modelTrainingConsentVersion: str
    exportedAt: str
    pseudonymizationMethod: str
    userCount: int
    workoutLogCount: int
    recommendationCount: int
    users: list[ExportUserRecord]


class StrengthPredictionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    exercise_key: Optional[str] = None
    features: dict[str, Optional[float]]


class ShadowPredictRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    pseudo_user_id: str = Field(min_length=8, max_length=128)
    prediction_date: str
    strength_requests: list[StrengthPredictionRequest] = Field(default_factory=list)
    adherence_features: Optional[dict[str, Optional[float]]] = None

    @field_validator("pseudo_user_id")
    @classmethod
    def reject_email_identifier(cls, value: str) -> str:
        if "@" in value:
            raise ValueError("pseudo_user_id must be pseudonymous and must not contain '@'")
        return value


class StrengthPredictionItem(BaseModel):
    exercise_key: Optional[str] = None
    predicted_e1rm_kg: Optional[float] = None
    baseline_last_e1rm_kg: Optional[float] = None
    is_estimate: bool = True


class AdherencePredictionItem(BaseModel):
    completion_probability: float
    baseline_prior_rate: float


class ShadowPredictResponse(BaseModel):
    model_version: str
    shadow_mode: Literal[True] = True
    predicted_at: str
    strength_predictions: list[StrengthPredictionItem] = Field(default_factory=list)
    adherence_prediction: Optional[AdherencePredictionItem] = None


class HealthResponse(BaseModel):
    status: Literal["ok"]
    model_version: Optional[str]
    shadow_mode: Literal[True] = True
    loaded_models: list[str]
