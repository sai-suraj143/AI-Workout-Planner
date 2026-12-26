export const COACHING_RULE_VERSION = 'coaching-v1';

/**
 * Proposed starting thresholds for progressive resistance coaching.
 * These are starting points to tune with real data, not validated standards.
 */
export const COACHING_CONFIG = {
  ruleVersion: COACHING_RULE_VERSION,

  // Rep range: plannedReps .. plannedReps + repRangeExtraTop
  repRangeExtraTop: 2,

  // Load increase: every planned set reaches top of range at RPE <= maxRpeForIncrease
  maxRpeForIncrease: 8,

  // Large step guard: if smallest available step > maxStepFractionOfLoad of current load,
  // require extraRepsForLargeStep extra reps above top of range before stepping up.
  maxStepFractionOfLoad: 0.1,
  extraRepsForLargeStep: 2,

  // Smallest available load increments (kg)
  defaultWeightStepKg: 2.5,
  equipmentWeightStepsKg: {
    barbell: 2.5,
    dumbbells: 2,
    dumbbell: 2,
    kettlebells: 4,
    kettlebell: 4,
    machines: 5,
    machine: 5,
    cable: 2.5,
    resistance_bands: 0,
    bands: 0,
    'resistance bands': 0,
    bodyweight: 0,
    none: 0,
    'no equipment': 0,
  } as Record<string, number>,

  // Load reduction: below bottom of rep range in consecutiveSessionsForReduce sessions running
  consecutiveSessionsForReduce: 2,
  reduceLoadFractionMin: 0.05,
  reduceLoadFractionMax: 0.1,
  reduceLoadFractionDefault: 0.075,

  // Strength estimate (Epley): weight * (1 + reps / oneRepMaxDivisor), 1..10 reps only
  oneRepMaxDivisor: 30,
  minRepsFor1RM: 1,
  maxRepsFor1RM: 10,

  // Plateau detection: >= 6 sessions over >= 3 weeks (21 days), < 0.5% weekly gain
  minSessionsForPlateau: 6,
  minDaysForPlateau: 21,
  maxWeeklyGainFractionForPlateau: 0.005,

  // Safety copy for pain
  painAdvice:
    'Pain was reported. Stop this movement, do not increase load, and see a qualified professional if pain persists.',
} as const;

export type CoachingConfig = typeof COACHING_CONFIG;
