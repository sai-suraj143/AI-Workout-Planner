export type CoachingAction =
  | 'no_history'
  | 'increase_load'
  | 'hold'
  | 'reduce_load'
  | 'pain_stop'
  | 'timed_exercise';

export interface RecommendedTarget {
  repRangeMin?: number;
  repRangeMax?: number;
  targetSets?: number;
  targetReps?: number;
  targetWeightKg?: number;
  targetDurationSeconds?: number;
  requiredRepsForStepUp?: number;
}

export interface PlateauInfo {
  isPlateau: boolean;
  sessionCount: number;
  spanDays: number;
  weeklyGainPercent: number | null;
  startOneRepMaxKg: number | null;
  endOneRepMaxKg: number | null;
  reason: string;
}

export interface CoachingRecommendation {
  recommendationId: string;
  action: CoachingAction;
  exerciseKey?: string;
  exerciseName: string;
  target: RecommendedTarget;
  reason: string;
  ruleVersion: string;
  shownAt: string;
  estimatedOneRepMaxKg?: number;
  isOneRepMaxEstimate?: boolean;
  plateau: PlateauInfo;
}

export interface NextTargetsResponse {
  success: boolean;
  ruleVersion: string;
  recommendations: CoachingRecommendation[];
}
