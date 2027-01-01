import mongoose, { Schema, Document, Model } from 'mongoose';
import type { CoachingAction, RecommendedTarget } from '../services/coaching/coaching.types';

export const CoachingActions = [
  'no_history',
  'increase_load',
  'hold',
  'reduce_load',
  'pain_stop',
  'timed_exercise',
] as const;

export interface ICoachingOutcome {
  status: 'completed' | 'skipped' | 'abandoned';
  completed: boolean;
  skipped: boolean;
  skipReason?: string;
  painReported?: boolean;
  actualSets?: number;
  actualReps?: number;
  actualWeightKg?: number;
  actualDurationSeconds?: number;
  averageRpe?: number;
}

export interface ICoachingShadowPrediction {
  modelVersion: string;
  predictedAt: Date;
  predictedOneRepMaxKg?: number | null;
  baselineLastOneRepMaxKg?: number | null;
  adherenceProbability?: number | null;
  baselinePriorRate?: number | null;
  latencyMs: number;
}

export interface ICoachingRecommendation extends Document {
  userId: mongoose.Types.ObjectId;
  planId?: mongoose.Types.ObjectId;
  dayIndex?: number;
  exerciseKey?: string;
  exerciseName: string;
  action: CoachingAction;
  target: RecommendedTarget;
  reason: string;
  ruleVersion: string;
  shownAt: Date;
  estimatedOneRepMaxKg?: number;
  plateau: boolean;
  shadowPrediction?: ICoachingShadowPrediction;
  outcomeWorkoutLogId?: mongoose.Types.ObjectId;
  outcomeExerciseLogId?: string;
  outcomeLoggedAt?: Date;
  outcome?: ICoachingOutcome;
  createdAt: Date;
  updatedAt: Date;
}

const RecommendedTargetSchema = new Schema<RecommendedTarget>(
  {
    repRangeMin: { type: Number },
    repRangeMax: { type: Number },
    targetSets: { type: Number },
    targetReps: { type: Number },
    targetWeightKg: { type: Number },
    targetDurationSeconds: { type: Number },
    requiredRepsForStepUp: { type: Number },
  },
  { _id: false },
);

const CoachingOutcomeSchema = new Schema<ICoachingOutcome>(
  {
    status: { type: String, enum: ['completed', 'skipped', 'abandoned'], required: true },
    completed: { type: Boolean, required: true },
    skipped: { type: Boolean, required: true },
    skipReason: { type: String },
    painReported: { type: Boolean },
    actualSets: { type: Number },
    actualReps: { type: Number },
    actualWeightKg: { type: Number },
    actualDurationSeconds: { type: Number },
    averageRpe: { type: Number },
  },
  { _id: false },
);

const CoachingShadowPredictionSchema = new Schema<ICoachingShadowPrediction>(
  {
    modelVersion: { type: String, required: true },
    predictedAt: { type: Date, required: true },
    predictedOneRepMaxKg: { type: Number, default: null },
    baselineLastOneRepMaxKg: { type: Number, default: null },
    adherenceProbability: { type: Number, default: null },
    baselinePriorRate: { type: Number, default: null },
    latencyMs: { type: Number, required: true },
  },
  { _id: false },
);

const CoachingRecommendationSchema = new Schema<ICoachingRecommendation>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    planId: {
      type: Schema.Types.ObjectId,
      ref: 'WorkoutPlan',
    },
    dayIndex: { type: Number, min: 0, max: 6 },
    exerciseKey: { type: String },
    exerciseName: { type: String, required: true },
    action: { type: String, enum: CoachingActions, required: true },
    target: { type: RecommendedTargetSchema, required: true },
    reason: { type: String, required: true },
    ruleVersion: { type: String, required: true },
    shownAt: { type: Date, required: true, default: Date.now },
    estimatedOneRepMaxKg: { type: Number },
    plateau: { type: Boolean, default: false },
    shadowPrediction: { type: CoachingShadowPredictionSchema },
    outcomeWorkoutLogId: {
      type: Schema.Types.ObjectId,
      ref: 'WorkoutLog',
    },
    outcomeExerciseLogId: { type: String },
    outcomeLoggedAt: { type: Date },
    outcome: { type: CoachingOutcomeSchema },
  },
  { timestamps: true },
);

CoachingRecommendationSchema.index({ userId: 1, shownAt: -1 });
CoachingRecommendationSchema.index({ userId: 1, planId: 1, dayIndex: 1, shownAt: -1 });
CoachingRecommendationSchema.index({ userId: 1, exerciseKey: 1, outcomeWorkoutLogId: 1, shownAt: -1 });

export const CoachingRecommendation: Model<ICoachingRecommendation> =
  mongoose.model<ICoachingRecommendation>('CoachingRecommendation', CoachingRecommendationSchema);
