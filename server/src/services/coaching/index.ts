export { COACHING_CONFIG, COACHING_RULE_VERSION, type CoachingConfig } from './coaching.config';
export {
  detectPlateau,
  estimateOneRepMax,
  recommendNextTarget,
  resolveWeightStepKg,
} from './coaching.rules';
export type {
  CoachingAction,
  CoachingRecommendationOutput,
  CoachingSessionInput,
  CoachingSetInput,
  OneRepMaxEstimate,
  PlannedExerciseInput,
  PlateauResult,
  RecommendedTarget,
} from './coaching.types';
