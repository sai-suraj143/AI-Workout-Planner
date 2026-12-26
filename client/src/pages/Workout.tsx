import { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { usePlan } from '../services/planService';
import {
  useNextTargets,
  findCoachingRecommendation,
  formatCoachingTargetLabel,
} from '../services/coachingService';
import {
  useActiveWorkout,
  useWorkout,
  useWorkoutHistory,
  useStartWorkout,
  useUpdateWorkout,
  useCompleteWorkout,
  useAbandonWorkout,
} from '../services/workoutLogService';
import type {
  SkipReason,
  WorkoutExerciseLog,
  WorkoutExercisePatch,
  WorkoutLogUpdatePayload,
  WorkoutSetLog,
} from '../types/workoutLog';
import { ArrowLeftIcon, SpinnerIcon } from '../components/icons';
import { ExerciseLogger } from '../components/workout/ExerciseLogger';
import {
  WORKOUT_SAVE_DEBOUNCE_MS,
  WorkoutSaveController,
} from '../utils/workoutSaveController';
import {
  countCompletedSets,
  findPreviousExerciseLog,
  getDisplaySets,
} from '../utils/workoutSetHelpers';

const toExercisePatch = (exercise: WorkoutExerciseLog): WorkoutExercisePatch => ({
  _id: exercise._id,
  ...(exercise.sets !== undefined ? { sets: exercise.sets } : {}),
  completed: exercise.completed,
  skipped: exercise.skipped,
  ...(exercise.skipReason !== undefined ? { skipReason: exercise.skipReason } : {}),
  ...(exercise.painReported !== undefined ? { painReported: exercise.painReported } : {}),
  ...(exercise.notes !== undefined ? { notes: exercise.notes } : {}),
});

const mergePayloads = (
  previous: WorkoutLogUpdatePayload,
  next: WorkoutLogUpdatePayload,
): WorkoutLogUpdatePayload => {
  const byId = new Map<string, WorkoutExercisePatch>();
  for (const patch of previous.exercises ?? []) {
    byId.set(patch._id, patch);
  }
  for (const patch of next.exercises ?? []) {
    const existing = byId.get(patch._id);
    byId.set(patch._id, existing ? { ...existing, ...patch } : patch);
  }

  return {
    ...previous,
    ...next,
    ...(byId.size > 0 ? { exercises: Array.from(byId.values()) } : {}),
  };
};

const Workout: React.FC = () => {
  const { planId, dayIndex } = useParams<{ planId: string; dayIndex: string }>();
  const navigate = useNavigate();

  const parsedDayIndex =
    dayIndex !== undefined && dayIndex !== '' && !Number.isNaN(Number(dayIndex))
      ? Number(dayIndex)
      : null;
  const { data: plan, isLoading: planLoading, error: planError } = usePlan(planId);
  const {
    data: activeWorkout,
    isLoading: activeWorkoutLoading,
    error: activeWorkoutError,
    refetch: refetchActiveWorkout,
  } = useActiveWorkout(planId ?? '', parsedDayIndex ?? -1);

  const [workoutId, setWorkoutId] = useState<string | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const [progressError, setProgressError] = useState<string | null>(null);
  const [activeExerciseId, setActiveExerciseId] = useState<string | null>(null);
  const [clockNow, setClockNow] = useState(() => Date.now());
  const [isFlushing, setIsFlushing] = useState(false);

  const [draftState, setDraftState] = useState<{
    workoutId: string | null;
    byId: Record<string, WorkoutExerciseLog>;
  }>({ workoutId: null, byId: {} });

  const currentWorkoutId = workoutId ?? activeWorkout?._id ?? '';
  const { data: workout, isLoading: workoutLoading, error: workoutError } =
    useWorkout(currentWorkoutId);
  const { data: workoutHistory } = useWorkoutHistory(20, 0);
  const { data: nextTargets } = useNextTargets(planId, parsedDayIndex);
  const { mutateAsync: startWorkout, isPending: isStarting } = useStartWorkout();
  const { mutateAsync: updateWorkout, isPending: isUpdating } = useUpdateWorkout();
  const { mutateAsync: completeWorkout, isPending: isCompleting } = useCompleteWorkout();
  const { mutateAsync: abandonWorkout, isPending: isAbandoning } = useAbandonWorkout();

  const [saveController] = useState(
    () =>
      new WorkoutSaveController<WorkoutLogUpdatePayload>({
        delayMs: WORKOUT_SAVE_DEBOUNCE_MS,
        merge: mergePayloads,
      }),
  );

  const activeDraftById =
    workout && draftState.workoutId === workout._id ? draftState.byId : {};

  const handleSave = useCallback(
    (id: string, updates: WorkoutLogUpdatePayload, options?: { keepalive?: boolean }) =>
      updateWorkout({ id, updates, keepalive: options?.keepalive }),
    [updateWorkout],
  );

  useEffect(() => {
    saveController.setHandlers({
      save: handleSave,
      onSaved: (savedId) => {
        setProgressError(null);
        if (!saveController.hasPending(savedId) && !saveController.hasFailed(savedId)) {
          setDraftState((prev) =>
            prev.workoutId === savedId ? { workoutId: savedId, byId: {} } : prev,
          );
        }
      },
      onError: (error) => {
        const detail =
          error instanceof Error && error.message ? ` (${error.message})` : '';
        setProgressError(
          `Could not save your workout progress${detail}. Your edits are kept on this screen — check your connection and retry.`,
        );
      },
    });
  }, [handleSave, saveController]);

  useEffect(() => {
    const activeId = workout?.status === 'in_progress' ? workout._id : null;
    if (!activeId) return;

    const flushHidden = () => {
      if (saveController.hasPending(activeId)) {
        void saveController.flush(activeId, { keepalive: true }).catch(() => {
          // Error is reported via onError.
        });
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushHidden();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', flushHidden);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', flushHidden);
      flushHidden();
    };
  }, [saveController, workout?._id, workout?.status]);

  useEffect(() => {
    if (workout?.status !== 'in_progress') return;
    const interval = window.setInterval(() => setClockNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [workout?._id, workout?.status]);

  const startedAt = workout ? new Date(workout.startedAt).getTime() : Number.NaN;
  const elapsedSeconds = Number.isNaN(startedAt)
    ? 0
    : Math.max(0, Math.floor((clockNow - startedAt) / 1000));

  const formatTime = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const exercises: WorkoutExerciseLog[] = (workout?.exercises ?? []).map(
    (ex) => activeDraftById[ex._id] ?? ex,
  );

  const updateExerciseDraft = (
    exerciseId: string,
    updater: (current: WorkoutExerciseLog) => WorkoutExerciseLog,
    immediate = false,
  ): Promise<void> | undefined => {
    if (!workout) return undefined;
    const base =
      activeDraftById[exerciseId] ??
      workout.exercises.find((ex) => ex._id === exerciseId);
    if (!base) return undefined;

    const updated = updater(base);
    setDraftState((prev) => ({
      workoutId: workout._id,
      byId: {
        ...(prev.workoutId === workout._id ? prev.byId : {}),
        [exerciseId]: updated,
      },
    }));

    const payload: WorkoutLogUpdatePayload = {
      exercises: [toExercisePatch(updated)],
    };

    if (immediate) {
      return saveController.saveImmediate(workout._id, payload);
    }
    saveController.schedule(workout._id, payload);
    return undefined;
  };

  const handleUpdateSets = (exerciseId: string, nextSets: WorkoutSetLog[]) => {
    updateExerciseDraft(exerciseId, (current) => ({
      ...current,
      sets: nextSets,
      actualSets: countCompletedSets(nextSets),
    }));
  };

  const handleChangeSkipReason = (exerciseId: string, reason: SkipReason | undefined) => {
    updateExerciseDraft(exerciseId, (current) => {
      const next: WorkoutExerciseLog = { ...current };
      if (reason === undefined) {
        delete next.skipReason;
      } else {
        next.skipReason = reason;
      }
      return next;
    });
  };

  const handleTogglePain = (exerciseId: string, painReported: boolean) => {
    updateExerciseDraft(exerciseId, (current) => ({
      ...current,
      painReported,
    }));
  };

  const handleChangeNotes = (exerciseId: string, notes: string) => {
    updateExerciseDraft(exerciseId, (current) => ({
      ...current,
      notes,
    }));
  };

  const handleCompleteExercise = async (exerciseId: string) => {
    try {
      await updateExerciseDraft(
        exerciseId,
        (current) => ({
          ...current,
          completed: true,
          skipped: false,
        }),
        true,
      );
      setProgressError(null);
    } catch {
      // Error surfaced via onError with retry option.
    }
  };

  const handleSkipExercise = async (exerciseId: string) => {
    try {
      await updateExerciseDraft(
        exerciseId,
        (current) => ({
          ...current,
          completed: false,
          skipped: true,
        }),
        true,
      );
      setProgressError(null);
    } catch {
      // Error surfaced via onError with retry option.
    }
  };

  const handleResumeExercise = async (exerciseId: string) => {
    try {
      await updateExerciseDraft(
        exerciseId,
        (current) => ({
          ...current,
          completed: false,
          skipped: false,
        }),
        true,
      );
      setActiveExerciseId(exerciseId);
      setProgressError(null);
    } catch {
      // Error surfaced via onError with retry option.
    }
  };

  const handleRetrySave = async () => {
    if (!workout) return;
    setIsFlushing(true);
    try {
      await saveController.flush(workout._id);
      setProgressError(null);
    } catch {
      // Error surfaced via onError.
    } finally {
      setIsFlushing(false);
    }
  };

  const handleCompleteWorkout = async () => {
    if (!workout) return;

    setIsFlushing(true);
    try {
      await saveController.flush(workout._id);
    } catch {
      setProgressError(
        'Could not save your pending progress before completing. Check your connection and retry.',
      );
      setIsFlushing(false);
      return;
    }

    try {
      await completeWorkout(workout._id);
      navigate('/history');
    } catch {
      setProgressError('Could not complete the workout. Please try again.');
    } finally {
      setIsFlushing(false);
    }
  };

  const handleAbandonWorkout = async () => {
    if (!workout) return;

    if (
      window.confirm(
        'Are you sure you want to abandon this workout? Your progress will be saved.',
      )
    ) {
      setIsFlushing(true);
      try {
        await saveController.flush(workout._id);
      } catch {
        setProgressError(
          'Could not save your pending progress before abandoning. Check your connection and retry.',
        );
        setIsFlushing(false);
        return;
      }

      try {
        await abandonWorkout(workout._id);
        navigate('/planner');
      } catch {
        setProgressError('Could not abandon the workout. Please try again.');
      } finally {
        setIsFlushing(false);
      }
    }
  };

  const handleStartWorkout = async () => {
    if (!planId || parsedDayIndex === null) return;

    try {
      const newWorkout = await startWorkout({ planId, dayIndex: parsedDayIndex });
      setWorkoutId(newWorkout._id);
    } catch (err) {
      const { data: existingWorkout } = await refetchActiveWorkout();
      if (existingWorkout) {
        setWorkoutId(existingWorkout._id);
        return;
      }
      setStartError(
        err instanceof Error ? err.message : 'Failed to start workout. Please try again.',
      );
    }
  };

  const missingParams =
    !planId ||
    parsedDayIndex === null ||
    !Number.isInteger(parsedDayIndex) ||
    parsedDayIndex < 0 ||
    parsedDayIndex > 6;

  useEffect(() => {
    if (missingParams) navigate('/planner');
  }, [missingParams, navigate]);

  if (missingParams) {
    return null;
  }

  if (workoutLoading || (!workout && (planLoading || activeWorkoutLoading))) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-ink-secondary">
        <SpinnerIcon className="mr-2 h-4 w-4 text-ink-muted" />
        <span className="text-sm">Loading workout</span>
      </div>
    );
  }

  if (workoutError || (!workout && (planError || activeWorkoutError))) {
    return (
      <div className="mx-auto max-w-xl py-12">
        <div className="af-card p-6 text-center">
          <p className="text-sm text-negative">
            Error loading workout: {(workoutError ?? planError ?? activeWorkoutError)?.message}
          </p>
          <button
            type="button"
            onClick={() => navigate('/planner')}
            className="af-btn-secondary mt-4"
          >
            Back to planner
          </button>
        </div>
      </div>
    );
  }

  const plannedDay = plan?.days.find((day) => day.dayIndex === parsedDayIndex);

  /* ---------------------------------------------- pre-start workout preview */
  if (!workout) {
    return (
      <div className="af-enter space-y-6">
        <div className="flex items-center justify-between gap-3">
          <Link
            to={`/planner/${planId}`}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-secondary transition-colors duration-150 hover:text-ink"
          >
            <ArrowLeftIcon />
            <span>Back to plan</span>
          </Link>
        </div>

        <header className="af-panel border-l-2 border-l-accent">
          <p className="text-sm font-medium text-accent-ink">Session preview</p>
          {plannedDay ? (
            <>
              <div className="mt-2 flex flex-wrap items-baseline justify-between gap-3">
                <h1 className="text-2xl font-medium tracking-tight text-ink sm:text-3xl">
                  {plannedDay.dayName.charAt(0).toUpperCase() + plannedDay.dayName.slice(1)} ·{' '}
                  {plannedDay.focus}
                </h1>
                <span className="af-meta af-num">{plannedDay.estimatedDuration} min target</span>
              </div>

              <ul className="mt-6 space-y-3">
                {plannedDay.exercises.map((exercise, index) => {
                  const rec = findCoachingRecommendation(nextTargets, exercise);
                  return (
                    <li
                      key={`${exercise.name}-${index}`}
                      className="rounded-xl border border-hairline bg-canvas p-4"
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="text-sm font-medium text-ink">{exercise.name}</p>
                        <p className="font-mono text-xs font-medium text-accent-ink af-num">
                          {exercise.sets !== undefined && exercise.reps !== undefined
                            ? `${exercise.sets} × ${exercise.reps} reps`
                            : exercise.durationSeconds !== undefined
                              ? `${exercise.durationSeconds}s`
                              : 'See instructions'}
                        </p>
                      </div>
                      <p className="mt-2 text-sm text-ink-secondary">{exercise.instructions}</p>
                      {rec && (
                        <div className="mt-2.5 rounded-lg border border-hairline bg-surface px-3 py-2 text-xs text-ink-secondary">
                          <span className="font-mono font-medium text-ink af-num">
                            {formatCoachingTargetLabel(rec)}
                          </span>
                          <p className="mt-0.5">{rec.reason}</p>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          ) : (
            <p className="mt-3 text-sm text-ink-secondary">
              This workout day is not available in the selected plan.
            </p>
          )}

          {startError && (
            <div className="af-alert-error mt-4" role="alert">
              {startError}
            </div>
          )}

          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-end">
            <button
              type="button"
              onClick={() => navigate(`/planner/${planId}`)}
              className="af-btn-secondary"
            >
              Back to plan
            </button>
            {plannedDay && !plannedDay.restDay && (
              <button
                type="button"
                onClick={handleStartWorkout}
                disabled={isStarting}
                className="af-btn-primary"
              >
                {isStarting ? (
                  <>
                    <SpinnerIcon />
                    Starting…
                  </>
                ) : (
                  'Start workout'
                )}
              </button>
            )}
          </div>
        </header>
      </div>
    );
  }

  /* --------------------------------------------------- active workout log */
  const dayHeading = workout.dayName.charAt(0).toUpperCase() + workout.dayName.slice(1);
  const completedCount = exercises.filter((ex) => ex.completed).length;
  const totalSetsDone = exercises.reduce(
    (sum, ex) => sum + countCompletedSets(getDisplaySets(ex)),
    0,
  );
  const totalSetsCount = exercises.reduce(
    (sum, ex) => sum + getDisplaySets(ex).length,
    0,
  );

  return (
    <div className="af-enter space-y-6">
      <div className="flex items-center justify-between gap-3">
        <Link
          to={`/planner/${workout.planId}`}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-secondary transition-colors duration-150 hover:text-ink"
        >
          <ArrowLeftIcon />
          <span>Back to plan</span>
        </Link>
      </div>

      {/* Workout Header + Live Stopwatch */}
      <header className="af-panel border-l-2 border-l-accent">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-2xl font-medium tracking-tight text-ink sm:text-3xl">
                {dayHeading} workout
              </h1>
              {workout.status === 'in_progress' ? (
                <span role="status" className="af-status-accent">
                  <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
                  In progress
                </span>
              ) : workout.status === 'completed' ? (
                <span className="af-status-positive">Completed</span>
              ) : (
                <span className="af-status-caution">Abandoned</span>
              )}
            </div>
            <p className="mt-1 text-sm text-ink-secondary">{workout.focus}</p>
            <p className="mt-2 font-mono text-xs text-ink-muted af-num">
              Planned {workout.plannedDuration} min · {completedCount}/{exercises.length}{' '}
              exercises done · {totalSetsDone}/{totalSetsCount} sets done
            </p>
          </div>

          <div className="rounded-xl border border-hairline bg-canvas px-5 py-3 text-left sm:text-right">
            <p className="text-xs text-ink-muted">Elapsed time</p>
            <p className="mt-1 font-mono text-3xl font-medium tracking-tight text-ink af-num">
              {formatTime(elapsedSeconds)}
            </p>
          </div>
        </div>

        {progressError && (
          <div
            role="alert"
            className="af-alert-error mt-4 flex flex-wrap items-center justify-between gap-3"
          >
            <span>{progressError}</span>
            <button
              type="button"
              onClick={handleRetrySave}
              disabled={isFlushing || isUpdating}
              className="af-btn-secondary h-8 shrink-0 px-3 text-xs"
            >
              {isFlushing || isUpdating ? 'Retrying…' : 'Retry save'}
            </button>
          </div>
        )}
      </header>

      {/* Exercises List */}
      <section aria-label="Session exercises" className="space-y-3">
        <h2 className="text-lg font-medium text-ink">Exercises</h2>

        {exercises.length > 0 ? (
          <div className="space-y-3">
            {exercises.map((exercise) => (
              <ExerciseLogger
                key={exercise._id}
                exercise={exercise}
                previousExercise={findPreviousExerciseLog(
                  workoutHistory,
                  workout._id,
                  exercise,
                )}
                recommendation={findCoachingRecommendation(nextTargets, exercise)}
                isActive={activeExerciseId === exercise._id}
                isSaving={isUpdating || isFlushing}
                onSelect={() => setActiveExerciseId(exercise._id)}
                onUpdateSets={handleUpdateSets}
                onChangeSkipReason={handleChangeSkipReason}
                onTogglePain={handleTogglePain}
                onChangeNotes={handleChangeNotes}
                onCompleteExercise={handleCompleteExercise}
                onSkipExercise={handleSkipExercise}
                onResumeExercise={handleResumeExercise}
              />
            ))}
          </div>
        ) : (
          <div className="af-panel text-center text-sm text-ink-secondary">
            No exercises found for this workout.
          </div>
        )}
      </section>

      {/* Workout Actions */}
      <footer className="flex flex-col gap-3 border-t border-hairline pt-6 sm:flex-row sm:items-center sm:justify-end">
        {workout.status === 'in_progress' ? (
          <>
            <button
              type="button"
              onClick={handleAbandonWorkout}
              disabled={isAbandoning || isCompleting || isFlushing}
              className="af-btn-secondary"
            >
              {isAbandoning ? 'Abandoning…' : 'Abandon workout'}
            </button>
            <button
              type="button"
              onClick={handleCompleteWorkout}
              disabled={isCompleting || isAbandoning || isFlushing}
              className="af-btn-primary"
            >
              {isCompleting ? 'Completing…' : 'Complete workout'}
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => navigate(`/planner/${workout.planId}`)}
              className="af-btn-secondary"
            >
              Back to planner
            </button>
            <button
              type="button"
              onClick={() => navigate('/history')}
              className="af-btn-primary"
            >
              View history
            </button>
          </>
        )}
      </footer>
    </div>
  );
};

export default Workout;
