import type {
  WorkoutExerciseLog,
  WorkoutLog,
  WorkoutLogUpdatePayload,
  WorkoutSetLog,
} from '../types/workoutLog';

export interface SetSuggestion {
  weightKg?: number;
  actualReps?: number;
  durationSeconds?: number;
  rpe?: number;
}

/**
 * Parses a numeric text input while preserving empty input as `undefined`
 * rather than coercing "" to 0.
 */
export const parseOptionalDecimal = (raw: string): number | undefined => {
  const normalized = raw.trim().replace(',', '.');
  if (normalized === '') return undefined;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : undefined;
};

export const parseOptionalInteger = (raw: string): number | undefined => {
  const normalized = raw.trim();
  if (normalized === '') return undefined;
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) return undefined;
  return Math.trunc(parsed);
};

/**
 * A set counts only when explicitly marked done (`completed === true`).
 */
export const countCompletedSets = (sets: WorkoutSetLog[] | undefined): number =>
  (sets ?? []).filter((set) => set.completed).length;

export const deriveExerciseSummaryFromSets = (
  sets: WorkoutSetLog[],
): { actualSets: number; actualReps: number; actualDuration?: number } => {
  const completed = [...sets]
    .filter((set) => set.completed)
    .sort((a, b) => a.setNumber - b.setNumber);

  const actualSets = completed.length;
  const lastWithReps = [...completed]
    .reverse()
    .find((set) => typeof set.actualReps === 'number');
  const actualReps = lastWithReps?.actualReps ?? 0;

  const hasDuration = completed.some((set) => typeof set.durationSeconds === 'number');
  const actualDuration = hasDuration
    ? completed.reduce((sum, set) => sum + (set.durationSeconds ?? 0), 0)
    : undefined;

  return { actualSets, actualReps, actualDuration };
};

/**
 * Ensures every exercise has editable set rows when displayed (even for older
 * logs or duration-only exercises without pre-created sets).
 */
export const getDisplaySets = (exercise: WorkoutExerciseLog): WorkoutSetLog[] => {
  if (exercise.sets && exercise.sets.length > 0) {
    return exercise.sets;
  }

  const count =
    typeof exercise.plannedSets === 'number' && exercise.plannedSets > 0
      ? Math.min(20, Math.trunc(exercise.plannedSets))
      : 1;

  return Array.from({ length: count }, (_unused, index) => ({
    setNumber: index + 1,
    ...(exercise.plannedReps !== undefined ? { targetReps: exercise.plannedReps } : {}),
    completed: false,
  }));
};

const normalizeName = (name: string): string => name.trim().toLowerCase();

/**
 * Finds the most recent completed session containing the same exercise
 * (matched by `exerciseKey`, `exerciseId`, or normalized `exerciseName`).
 */
export const findPreviousExerciseLog = (
  history: WorkoutLog[] | undefined,
  currentWorkoutId: string,
  target: WorkoutExerciseLog,
): WorkoutExerciseLog | undefined => {
  if (!history || history.length === 0) return undefined;

  const completedLogs = history
    .filter((log) => log._id !== currentWorkoutId && log.status === 'completed')
    .sort(
      (a, b) =>
        new Date(b.completedAt ?? b.workoutDate ?? b.createdAt).getTime() -
        new Date(a.completedAt ?? a.workoutDate ?? a.createdAt).getTime(),
    );

  const targetName = normalizeName(target.exerciseName);

  for (const log of completedLogs) {
    const match = log.exercises.find((candidate) => {
      if (target.exerciseKey && candidate.exerciseKey) {
        return target.exerciseKey === candidate.exerciseKey;
      }
      if (target.exerciseId && candidate.exerciseId) {
        return target.exerciseId === candidate.exerciseId;
      }
      return normalizeName(candidate.exerciseName) === targetName;
    });

    if (match) return match;
  }

  return undefined;
};

/**
 * Extracts unconfirmed suggestions for a given set number from a previous
 * session's exercise log.
 */
export const getSetSuggestion = (
  previousExercise: WorkoutExerciseLog | undefined,
  setNumber: number,
): SetSuggestion | undefined => {
  if (!previousExercise) return undefined;

  if (previousExercise.sets && previousExercise.sets.length > 0) {
    const exact = previousExercise.sets.find((s) => s.setNumber === setNumber);
    const fallback =
      exact ??
      [...previousExercise.sets].filter((s) => s.completed).slice(-1)[0] ??
      previousExercise.sets[previousExercise.sets.length - 1];

    if (!fallback) return undefined;
    const suggestion: SetSuggestion = {
      ...(fallback.weightKg !== undefined ? { weightKg: fallback.weightKg } : {}),
      ...(fallback.actualReps !== undefined ? { actualReps: fallback.actualReps } : {}),
      ...(fallback.durationSeconds !== undefined
        ? { durationSeconds: fallback.durationSeconds }
        : {}),
      ...(fallback.rpe !== undefined ? { rpe: fallback.rpe } : {}),
    };

    return Object.keys(suggestion).length > 0 ? suggestion : undefined;
  }

  // Fallback for legacy v1 logs without per-set arrays
  const suggestion: SetSuggestion = {
    ...(previousExercise.actualReps !== undefined && previousExercise.actualReps > 0
      ? { actualReps: previousExercise.actualReps }
      : {}),
    ...(previousExercise.actualDuration !== undefined && previousExercise.actualDuration > 0
      ? { durationSeconds: previousExercise.actualDuration }
      : {}),
  };

  return Object.keys(suggestion).length > 0 ? suggestion : undefined;
};

/**
 * Optimistically merges partial `PUT /workouts/:id` exercise patches into a
 * cached `WorkoutLog` without dropping unmentioned exercises or metadata.
 */
export const mergeWorkoutUpdates = (
  workout: WorkoutLog,
  updates: WorkoutLogUpdatePayload,
): WorkoutLog => {
  const patchById = new Map((updates.exercises ?? []).map((patch) => [patch._id, patch]));

  const nextExercises = workout.exercises.map((exercise) => {
    const patch = patchById.get(exercise._id);
    if (!patch) return exercise;

    const nextSets = patch.sets !== undefined ? patch.sets : exercise.sets;
    const derived =
      patch.sets !== undefined ? deriveExerciseSummaryFromSets(patch.sets) : undefined;

    return {
      ...exercise,
      ...(patch.completed !== undefined ? { completed: patch.completed } : {}),
      ...(patch.skipped !== undefined ? { skipped: patch.skipped } : {}),
      ...(patch.skipReason !== undefined ? { skipReason: patch.skipReason } : {}),
      ...(patch.painReported !== undefined ? { painReported: patch.painReported } : {}),
      ...(patch.notes !== undefined ? { notes: patch.notes } : {}),
      ...(nextSets !== undefined ? { sets: nextSets } : {}),
      ...(derived
        ? {
            actualSets: derived.actualSets,
            actualReps: derived.actualReps,
            ...(derived.actualDuration !== undefined
              ? { actualDuration: derived.actualDuration }
              : {}),
          }
        : {}),
    };
  });

  return {
    ...workout,
    ...(updates.actualDuration !== undefined ? { actualDuration: updates.actualDuration } : {}),
    ...(updates.notes !== undefined ? { notes: updates.notes } : {}),
    exercises: nextExercises,
  };
};
