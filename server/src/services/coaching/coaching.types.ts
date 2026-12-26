export type CoachingAction =
  | 'no_history'
  | 'increase_load'
  | 'hold'
  | 'reduce_load'
  | 'pain_stop'
  | 'timed_exercise';

export interface CoachingSetInput {
  setNumber: number;
  actualReps?: number;
  weightKg?: number;
  durationSeconds?: number;
  rpe?: number;
  completed: boolean;
}

export interface CoachingSessionInput {
  workoutDate: Date | string;
  sets: CoachingSetInput[];
  painReported?: boolean;
  skipped?: boolean;
  skipReason?: string;
}

export interface PlannedExerciseInput {
  exerciseKey?: string;
  exerciseName: string;
  equipment?: string | null;
  plannedSets?: number;
  plannedReps?: number;
  plannedDurationSeconds?: number;
  weightStepKg?: number;
}

export interface OneRepMaxEstimate {
  valueKg: number;
  formula: 'epley';
  sourceWeightKg: number;
  sourceReps: number;
  isEstimate: true;
  note: string;
}

export interface PlateauResult {
  isPlateau: boolean;
  sessionCount: number;
  spanDays: number;
  weeklyGainPercent: number | null;
  startOneRepMaxKg: number | null;
  endOneRepMaxKg: number | null;
  reason: string;
}

export interface RecommendedTarget {
  repRangeMin?: number;
  repRangeMax?: number;
  targetSets?: number;
  targetReps?: number;
  targetWeightKg?: number;
  targetDurationSeconds?: number;
  requiredRepsForStepUp?: number;
}

export interface CoachingRecommendationOutput {
  action: CoachingAction;
  exerciseKey?: string;
  exerciseName: string;
  target: RecommendedTarget;
  reason: string;
  ruleVersion: string;
  estimatedOneRepMaxKg?: number;
  isOneRepMaxEstimate?: boolean;
  plateau: PlateauResult;
}
