import { COACHING_CONFIG, type CoachingConfig } from './coaching.config';
import type {
  CoachingRecommendationOutput,
  CoachingSessionInput,
  CoachingSetInput,
  OneRepMaxEstimate,
  PlannedExerciseInput,
  PlateauResult,
} from './coaching.types';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

const roundTo = (value: number, decimals: number): number => {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
};

const toTimestamp = (value: Date | string): number => {
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? ms : 0;
};

const hasPain = (session: CoachingSessionInput | undefined): boolean =>
  Boolean(session && (session.painReported === true || session.skipReason === 'pain'));

const completedSetsOf = (session: CoachingSessionInput): CoachingSetInput[] =>
  (session.sets ?? []).filter((set) => set.completed === true);

const getReferenceLoadKg = (sets: CoachingSetInput[]): number | undefined => {
  const weights = sets
    .map((set) => set.weightKg)
    .filter((w): w is number => typeof w === 'number' && Number.isFinite(w) && w > 0);
  if (weights.length === 0) return undefined;
  return Math.max(...weights);
};

export const resolveWeightStepKg = (
  equipment: string | null | undefined,
  config: CoachingConfig = COACHING_CONFIG,
): number => {
  if (!equipment) return config.defaultWeightStepKg;
  const key = equipment.trim().toLowerCase();
  if (key in config.equipmentWeightStepsKg) {
    return config.equipmentWeightStepsKg[key];
  }
  return config.defaultWeightStepKg;
};

/**
 * Reduces load by 5% to 10%. Prefers snapping to the available step when the
 * snapped value stays strictly inside the [5%, 10%] reduction band; otherwise
 * rounds to 0.5 kg (or 0.1 kg for light loads) inside the band.
 */
const computeReducedLoadKg = (
  currentLoadKg: number,
  stepKg: number,
  config: CoachingConfig,
): { targetWeightKg: number; reductionPercent: number } => {
  const minAllowed = currentLoadKg * (1 - config.reduceLoadFractionMax);
  const maxAllowed = currentLoadKg * (1 - config.reduceLoadFractionMin);
  const rawTarget = currentLoadKg * (1 - config.reduceLoadFractionDefault);

  let chosen = roundTo(rawTarget, 1);
  if (stepKg > 0) {
    const snapped = Math.round(rawTarget / stepKg) * stepKg;
    if (snapped >= minAllowed && snapped <= maxAllowed) {
      chosen = roundTo(snapped, 2);
    } else {
      const halfKg = Math.round(rawTarget * 2) / 2;
      if (halfKg >= minAllowed && halfKg <= maxAllowed) {
        chosen = halfKg;
      }
    }
  }

  chosen = Math.min(maxAllowed, Math.max(minAllowed, chosen));
  chosen = roundTo(chosen, 2);
  const reductionPercent = roundTo(((currentLoadKg - chosen) / currentLoadKg) * 100, 1);
  return { targetWeightKg: chosen, reductionPercent };
};

/**
 * Epley 1RM estimate: weight * (1 + reps / 30), only for sets of 1 to 10 reps.
 * Accuracy drops at higher reps and varies by exercise, so callers must treat
 * it as an estimate for trends only.
 */
export const estimateOneRepMax = (
  weightKg: number | undefined,
  reps: number | undefined,
  config: CoachingConfig = COACHING_CONFIG,
): OneRepMaxEstimate | null => {
  if (
    typeof weightKg !== 'number' ||
    !Number.isFinite(weightKg) ||
    weightKg <= 0 ||
    typeof reps !== 'number' ||
    !Number.isFinite(reps) ||
    !Number.isInteger(reps) ||
    reps < config.minRepsFor1RM ||
    reps > config.maxRepsFor1RM
  ) {
    return null;
  }

  const valueKg = roundTo(weightKg * (1 + reps / config.oneRepMaxDivisor), 2);
  return {
    valueKg,
    formula: 'epley',
    sourceWeightKg: weightKg,
    sourceReps: reps,
    isEstimate: true,
    note: 'Estimated 1RM (Epley formula, 1–10 reps only). Accuracy varies by exercise; use mainly for trends.',
  };
};

const bestEstimatedStrengthInSession = (
  session: CoachingSessionInput,
  config: CoachingConfig,
): number | null => {
  let best: number | null = null;
  for (const set of completedSetsOf(session)) {
    const estimate = estimateOneRepMax(set.weightKg, set.actualReps, config);
    if (estimate && (best === null || estimate.valueKg > best)) {
      best = estimate.valueKg;
    }
  }
  return best;
};

/**
 * Detects a strength plateau: at least 6 qualifying sessions spanning at least
 * 3 weeks (21 days) where best estimated strength rises under 0.5% per week.
 */
export const detectPlateau = (
  sessions: CoachingSessionInput[],
  config: CoachingConfig = COACHING_CONFIG,
): PlateauResult => {
  const qualifying = sessions
    .map((session) => ({
      timestamp: toTimestamp(session.workoutDate),
      best1RM: bestEstimatedStrengthInSession(session, config),
    }))
    .filter((entry): entry is { timestamp: number; best1RM: number } => entry.best1RM !== null)
    .sort((a, b) => a.timestamp - b.timestamp);

  if (qualifying.length < config.minSessionsForPlateau) {
    return {
      isPlateau: false,
      sessionCount: qualifying.length,
      spanDays:
        qualifying.length >= 2
          ? roundTo((qualifying[qualifying.length - 1].timestamp - qualifying[0].timestamp) / MS_PER_DAY, 1)
          : 0,
      weeklyGainPercent: null,
      startOneRepMaxKg: qualifying[0]?.best1RM ?? null,
      endOneRepMaxKg: qualifying[qualifying.length - 1]?.best1RM ?? null,
      reason: `Need at least ${config.minSessionsForPlateau} sessions with estimated strength (1–10 reps) to check for a plateau.`,
    };
  }

  const first = qualifying[0];
  const last = qualifying[qualifying.length - 1];
  const spanDays = (last.timestamp - first.timestamp) / MS_PER_DAY;

  if (spanDays < config.minDaysForPlateau) {
    return {
      isPlateau: false,
      sessionCount: qualifying.length,
      spanDays: roundTo(spanDays, 1),
      weeklyGainPercent: null,
      startOneRepMaxKg: first.best1RM,
      endOneRepMaxKg: last.best1RM,
      reason: `Need at least ${config.minDaysForPlateau} days (3 weeks) of history to check for a plateau.`,
    };
  }

  const weeks = spanDays / 7;
  const startOneRepMaxKg = first.best1RM;
  const endOneRepMaxKg = Math.max(...qualifying.slice(1).map((entry) => entry.best1RM));
  const weeklyGainFraction = ((endOneRepMaxKg - startOneRepMaxKg) / startOneRepMaxKg) / weeks;
  const weeklyGainPercent = roundTo(weeklyGainFraction * 100, 2);
  const isPlateau = weeklyGainFraction < config.maxWeeklyGainFractionForPlateau;

  return {
    isPlateau,
    sessionCount: qualifying.length,
    spanDays: roundTo(spanDays, 1),
    weeklyGainPercent,
    startOneRepMaxKg,
    endOneRepMaxKg,
    reason: isPlateau
      ? `Plateau detected: estimated strength changed ${weeklyGainPercent}% per week over ${roundTo(weeks, 1)} weeks (${qualifying.length} sessions).`
      : `Progressing: estimated strength rose ${weeklyGainPercent}% per week over ${roundTo(weeks, 1)} weeks (${qualifying.length} sessions).`,
  };
};

const isSessionBelowRangeBottom = (
  session: CoachingSessionInput,
  repRangeMin: number,
): boolean => {
  const completed = completedSetsOf(session);
  return completed.some(
    (set) => typeof set.actualReps === 'number' && set.actualReps < repRangeMin,
  );
};

/**
 * Pure recommendation engine for an exercise's next session target.
 * Returns a target plus a plain-language reason. Never returns a weight when
 * there is no history.
 */
export const recommendNextTarget = (
  exercise: PlannedExerciseInput,
  sessions: CoachingSessionInput[],
  config: CoachingConfig = COACHING_CONFIG,
): CoachingRecommendationOutput => {
  const ordered = [...sessions].sort(
    (a, b) => toTimestamp(b.workoutDate) - toTimestamp(a.workoutDate),
  );
  const plateau = detectPlateau(ordered, config);
  const latestAnySession = ordered[0];
  const sessionsWithCompletedSets = ordered.filter((s) => completedSetsOf(s).length > 0);
  const latestCompletedSession = sessionsWithCompletedSets[0];
  const latestBest1RM = latestCompletedSession
    ? bestEstimatedStrengthInSession(latestCompletedSession, config)
    : null;

  const base = {
    ...(exercise.exerciseKey ? { exerciseKey: exercise.exerciseKey } : {}),
    exerciseName: exercise.exerciseName,
    ruleVersion: config.ruleVersion,
    ...(latestBest1RM !== null
      ? { estimatedOneRepMaxKg: latestBest1RM, isOneRepMaxEstimate: true }
      : {}),
    plateau,
  };

  // Pain always overrides progression, even on timed exercises.
  if (hasPain(latestAnySession)) {
    return {
      ...base,
      action: 'pain_stop',
      target: {
        ...(exercise.plannedSets !== undefined ? { targetSets: exercise.plannedSets } : {}),
        ...(exercise.plannedReps !== undefined
          ? {
              repRangeMin: exercise.plannedReps,
              repRangeMax: exercise.plannedReps + config.repRangeExtraTop,
            }
          : {}),
        ...(exercise.plannedDurationSeconds !== undefined
          ? { targetDurationSeconds: exercise.plannedDurationSeconds }
          : {}),
      },
      reason: config.painAdvice,
    };
  }

  // Timed exercises do not use rep-range or load-step progression.
  if (
    exercise.plannedDurationSeconds !== undefined &&
    exercise.plannedReps === undefined
  ) {
    return {
      ...base,
      action: 'timed_exercise',
      target: {
        ...(exercise.plannedSets !== undefined ? { targetSets: exercise.plannedSets } : {}),
        targetDurationSeconds: exercise.plannedDurationSeconds,
      },
      reason: `Timed exercise: aim for ${exercise.plannedDurationSeconds} seconds per set with steady form. Weight progression does not apply.`,
    };
  }

  const repRangeMin = exercise.plannedReps;
  const repRangeMax =
    repRangeMin !== undefined ? repRangeMin + config.repRangeExtraTop : undefined;

  // No completed history -> return no weight.
  if (!latestCompletedSession || repRangeMin === undefined || repRangeMax === undefined) {
    return {
      ...base,
      action: 'no_history',
      target: {
        ...(exercise.plannedSets !== undefined ? { targetSets: exercise.plannedSets } : {}),
        ...(repRangeMin !== undefined ? { repRangeMin, targetReps: repRangeMin } : {}),
        ...(repRangeMax !== undefined ? { repRangeMax } : {}),
      },
      reason:
        repRangeMin !== undefined && repRangeMax !== undefined
          ? `No previous completed sessions yet. Choose a manageable load and work within ${repRangeMin}–${repRangeMax} reps.`
          : 'No previous completed sessions yet. Choose a manageable load and log your sets.',
    };
  }

  const latestSets = completedSetsOf(latestCompletedSession);
  const referenceLoadKg = getReferenceLoadKg(latestSets);
  const stepKg = exercise.weightStepKg ?? resolveWeightStepKg(exercise.equipment, config);
  const plannedSetsCount = exercise.plannedSets ?? latestSets.length;
  const isLargeStep =
    referenceLoadKg !== undefined &&
    stepKg > 0 &&
    stepKg > referenceLoadKg * config.maxStepFractionOfLoad;
  const requiredRepsForStepUp = isLargeStep
    ? repRangeMax + config.extraRepsForLargeStep
    : repRangeMax;

  const plateauSuffix = plateau.isPlateau ? ` Note: ${plateau.reason}` : '';

  // Check Reduce: below bottom of range in 2 consecutive sessions.
  const recentForReduce = sessionsWithCompletedSets.slice(0, config.consecutiveSessionsForReduce);
  if (
    recentForReduce.length >= config.consecutiveSessionsForReduce &&
    recentForReduce.every((session) => isSessionBelowRangeBottom(session, repRangeMin))
  ) {
    if (referenceLoadKg !== undefined && referenceLoadKg > 0) {
      const { targetWeightKg, reductionPercent } = computeReducedLoadKg(
        referenceLoadKg,
        stepKg,
        config,
      );
      return {
        ...base,
        action: 'reduce_load',
        target: {
          repRangeMin,
          repRangeMax,
          targetSets: plannedSetsCount,
          targetReps: repRangeMin,
          targetWeightKg,
        },
        reason: `Reps fell below ${repRangeMin} in ${config.consecutiveSessionsForReduce} sessions running. Lower weight by ${reductionPercent}% to ${targetWeightKg} kg and rebuild from ${repRangeMin} reps.${plateauSuffix}`,
      };
    }

    return {
      ...base,
      action: 'reduce_load',
      target: {
        repRangeMin,
        repRangeMax,
        targetSets: plannedSetsCount,
        targetReps: repRangeMin,
      },
      reason: `Reps fell below ${repRangeMin} in ${config.consecutiveSessionsForReduce} sessions running. Ease the difficulty and rebuild from ${repRangeMin} reps.${plateauSuffix}`,
    };
  }

  // Evaluate Increase vs Hold on the most recent completed session.
  const completedAllPlannedSets = latestSets.length >= plannedSetsCount;
  const allSetsHaveRpe = latestSets.every((set) => typeof set.rpe === 'number');
  const allSetsWithinRpeCap =
    allSetsHaveRpe && latestSets.every((set) => (set.rpe as number) <= config.maxRpeForIncrease);
  const allSetsReachedTopOfRange = latestSets.every(
    (set) => typeof set.actualReps === 'number' && set.actualReps >= repRangeMax,
  );
  const allSetsReachedStepUpReps = latestSets.every(
    (set) => typeof set.actualReps === 'number' && set.actualReps >= requiredRepsForStepUp,
  );

  if (
    completedAllPlannedSets &&
    allSetsReachedStepUpReps &&
    allSetsWithinRpeCap &&
    referenceLoadKg !== undefined &&
    stepKg > 0
  ) {
    const nextWeightKg = roundTo(referenceLoadKg + stepKg, 2);
    const largeStepNote = isLargeStep
      ? ` (extra ${config.extraRepsForLargeStep} reps reached for the +${stepKg} kg jump over 10%)`
      : '';
    return {
      ...base,
      action: 'increase_load',
      target: {
        repRangeMin,
        repRangeMax,
        targetSets: plannedSetsCount,
        targetReps: repRangeMin,
        targetWeightKg: nextWeightKg,
        requiredRepsForStepUp,
      },
      reason: `All ${plannedSetsCount} sets hit ${requiredRepsForStepUp}+ reps at RPE ${config.maxRpeForIncrease} or lower${largeStepNote}. Increase to ${nextWeightKg} kg (+${stepKg} kg) and aim for ${repRangeMin}–${repRangeMax} reps.${plateauSuffix}`,
    };
  }

  // Hold reasons (plain and specific).
  let holdReason: string;
  if (completedAllPlannedSets && allSetsReachedTopOfRange && !allSetsHaveRpe) {
    holdReason = `You reached ${repRangeMax} reps on all sets, but effort (RPE) was not recorded. Hold current load and log RPE next time before stepping up.`;
  } else if (completedAllPlannedSets && allSetsReachedTopOfRange && isLargeStep && !allSetsReachedStepUpReps) {
    holdReason = `The next step (+${stepKg} kg) is more than ${Math.round(config.maxStepFractionOfLoad * 100)}% of ${referenceLoadKg} kg. Hold at ${referenceLoadKg} kg until every set reaches ${requiredRepsForStepUp} reps at RPE ${config.maxRpeForIncrease} or lower.`;
  } else if (completedAllPlannedSets && allSetsReachedTopOfRange && !allSetsWithinRpeCap) {
    holdReason = `All sets reached ${repRangeMax} reps, but RPE was above ${config.maxRpeForIncrease}. Hold current load until all sets stay at RPE ${config.maxRpeForIncrease} or lower.`;
  } else if (completedAllPlannedSets && allSetsReachedStepUpReps && allSetsWithinRpeCap && stepKg === 0) {
    holdReason = `All sets reached ${repRangeMax}+ reps at RPE ${config.maxRpeForIncrease} or lower. No load step applies to this equipment, so hold or add reps/a harder variation.`;
  } else {
    holdReason = `Hold current load and work toward ${repRangeMax} reps on all ${plannedSetsCount} sets at RPE ${config.maxRpeForIncrease} or lower before stepping up.`;
  }

  return {
    ...base,
    action: 'hold',
    target: {
      repRangeMin,
      repRangeMax,
      targetSets: plannedSetsCount,
      targetReps: isLargeStep && allSetsReachedTopOfRange ? requiredRepsForStepUp : repRangeMax,
      ...(referenceLoadKg !== undefined ? { targetWeightKg: referenceLoadKg } : {}),
      ...(isLargeStep ? { requiredRepsForStepUp } : {}),
    },
    reason: `${holdReason}${plateauSuffix}`,
  };
};
