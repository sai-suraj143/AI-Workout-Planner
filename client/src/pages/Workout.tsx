import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { usePlan } from '../services/planService';
import {
  useActiveWorkout,
  useWorkout,
  useStartWorkout,
  useUpdateWorkout,
  useCompleteWorkout,
  useAbandonWorkout,
} from '../services/workoutLogService';
import type { WorkoutExerciseLog, WorkoutLog } from '../types/workoutLog';
import {
  WORKOUT_SAVE_DEBOUNCE_MS,
  WorkoutSaveController,
} from '../utils/workoutSaveController';
import { ArrowLeftIcon, CheckIcon, SpinnerIcon } from '../components/icons';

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
  const [activeExerciseIndex, setActiveExerciseIndex] = useState<number | null>(null);
  const [clockNow, setClockNow] = useState(() => Date.now());

  const currentWorkoutId = workoutId ?? activeWorkout?._id ?? '';
  const { data: workout, isLoading: workoutLoading, error: workoutError } =
    useWorkout(currentWorkoutId);
  const { mutateAsync: startWorkout, isPending: isStarting } = useStartWorkout();
  const { mutateAsync: updateWorkout, isPending: isUpdating } = useUpdateWorkout();
  const { mutateAsync: completeWorkout, isPending: isCompleting } = useCompleteWorkout();
  const { mutateAsync: abandonWorkout, isPending: isAbandoning } = useAbandonWorkout();

  const [entrySetReps, setEntrySetReps] = useState<Record<string, number>>({});
  const [entrySets, setEntrySets] = useState<Record<number, number>>({});
  const [entryReps, setEntryReps] = useState<Record<number, number>>({});
  const [entrySeconds, setEntrySeconds] = useState<Record<number, number>>({});
  const [entryNotes, setEntryNotes] = useState<Record<number, string>>({});
  const [isFlushing, setIsFlushing] = useState(false);

  const updateWorkoutRef = useRef(updateWorkout);
  useEffect(() => {
    updateWorkoutRef.current = updateWorkout;
  }, [updateWorkout]);

  const [saveController] = useState(
    () =>
      new WorkoutSaveController<Partial<WorkoutLog>>({
        delayMs: WORKOUT_SAVE_DEBOUNCE_MS,
        save: (id, updates, options) =>
          updateWorkoutRef.current({ id, updates, keepalive: options?.keepalive }),
        onSaved: () => setProgressError(null),
        onError: () =>
          setProgressError('Could not save your workout progress. Please try again.'),
      }),
  );

  useEffect(() => {
    setEntrySetReps({});
    setEntrySets({});
    setEntryReps({});
    setEntrySeconds({});
    setEntryNotes({});
  }, [workout?._id]);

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

  const withEntries = (
    list: WorkoutExerciseLog[],
    overrides?: {
      index: number;
      actualSets?: number;
      actualReps?: number;
      actualDuration?: number;
      notes?: string;
    },
  ): WorkoutExerciseLog[] =>
    list.map((ex, idx) => ({
      ...ex,
      ...(entrySets[idx] !== undefined ? { actualSets: entrySets[idx] } : {}),
      ...(entryReps[idx] !== undefined ? { actualReps: entryReps[idx] } : {}),
      ...(entrySeconds[idx] !== undefined ? { actualDuration: entrySeconds[idx] } : {}),
      ...(entryNotes[idx] !== undefined ? { notes: entryNotes[idx] } : {}),
      ...(overrides && overrides.index === idx
        ? {
            ...(overrides.actualSets !== undefined ? { actualSets: overrides.actualSets } : {}),
            ...(overrides.actualReps !== undefined ? { actualReps: overrides.actualReps } : {}),
            ...(overrides.actualDuration !== undefined
              ? { actualDuration: overrides.actualDuration }
              : {}),
            ...(overrides.notes !== undefined ? { notes: overrides.notes } : {}),
          }
        : {}),
    }));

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

  const selectExercise = (index: number) => {
    setActiveExerciseIndex(index);
  };

  const completeExercise = async (exerciseIndex: number) => {
    if (!workout) return;

    const updatedExercises = withEntries([...workout.exercises]);
    const exercise = updatedExercises[exerciseIndex];

    updatedExercises[exerciseIndex] = {
      ...exercise,
      completed: true,
      skipped: false,
    };

    try {
      await saveController.saveImmediate(workout._id, {
        exercises: updatedExercises,
      });
      setProgressError(null);
    } catch {
      setProgressError('Could not save this exercise. Please try again.');
    }
  };

  const completeSet = (exerciseIndex: number, setNumber: number, actualReps: number) => {
    if (!workout) return;

    const nextActualSets = Math.max(
      entrySets[exerciseIndex] ?? workout.exercises[exerciseIndex]?.actualSets ?? 0,
      setNumber,
    );
    setEntrySets((prev) => ({ ...prev, [exerciseIndex]: nextActualSets }));

    const updatedExercises = withEntries([...workout.exercises], {
      index: exerciseIndex,
      actualSets: nextActualSets,
      actualReps,
    });

    saveController.schedule(workout._id, {
      exercises: updatedExercises,
    });
  };

  const completeDurationExercise = (exerciseIndex: number, actualDuration: number) => {
    if (!workout) return;

    const updatedExercises = withEntries([...workout.exercises], {
      index: exerciseIndex,
      actualDuration,
    });

    saveController.schedule(workout._id, {
      exercises: updatedExercises,
    });
  };

  const skipExercise = async (exerciseIndex: number) => {
    if (!workout) return;

    const updatedExercises = withEntries([...workout.exercises]);
    const exercise = updatedExercises[exerciseIndex];

    updatedExercises[exerciseIndex] = {
      ...exercise,
      completed: false,
      skipped: true,
    };

    try {
      await saveController.saveImmediate(workout._id, {
        exercises: updatedExercises,
      });
      setProgressError(null);
    } catch {
      setProgressError('Could not save this exercise. Please try again.');
    }
  };

  const handleCompleteWorkout = async () => {
    if (!workout) return;

    setIsFlushing(true);
    try {
      await saveController.flush(workout._id);
    } catch {
      setProgressError('Could not save your pending progress before completing. Please try again.');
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
        setProgressError('Could not save your pending progress before abandoning. Please try again.');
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
                {plannedDay.exercises.map((exercise, index) => (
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
                  </li>
                ))}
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
  const completedCount = workout.exercises.filter((ex) => ex.completed).length;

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
              Planned {workout.plannedDuration} min · {completedCount}/{workout.exercises.length}{' '}
              exercises done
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
          <div role="alert" className="af-alert-error mt-4">
            {progressError}
          </div>
        )}
      </header>

      {/* Exercises List */}
      <section aria-label="Session exercises" className="space-y-3">
        <h2 className="text-lg font-medium text-ink">Exercises</h2>

        {workout.exercises.length > 0 ? (
          <div className="space-y-3">
            {workout.exercises.map((exercise, index) => {
              const isActive = activeExerciseIndex === index;
              const isCompleted = exercise.completed;
              const isSkipped = exercise.skipped;
              const repSets = exercise.plannedSets ?? 0;
              const repReps = exercise.plannedReps ?? 0;
              const durSeconds = exercise.plannedDuration ?? 0;

              return (
                <div
                  key={exercise._id}
                  onClick={() => !isCompleted && !isSkipped && selectExercise(index)}
                  className={`rounded-2xl border p-5 transition-colors duration-150 ${
                    isCompleted
                      ? 'border-positive/25 bg-positive-tint/50'
                      : isSkipped
                        ? 'border-caution/25 bg-caution-tint/50'
                        : isActive
                          ? 'border-hairline-strong border-l-2 border-l-accent bg-surface shadow-[0_1px_2px_rgba(28,25,23,0.05)]'
                          : 'cursor-pointer border-hairline bg-surface hover:bg-raised/40'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="text-base font-medium text-ink">{exercise.exerciseName}</h3>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-xs text-ink-secondary af-num">
                        <span>
                          Planned:{' '}
                          {exercise.plannedSets !== undefined && exercise.plannedReps !== undefined
                            ? `${exercise.plannedSets} × ${exercise.plannedReps} reps`
                            : exercise.plannedDuration !== undefined
                              ? `${exercise.plannedDuration}s`
                              : '—'}
                        </span>
                        <span>
                          Actual:{' '}
                          {exercise.actualSets !== undefined && exercise.actualReps !== undefined
                            ? `${exercise.actualSets} × ${exercise.actualReps} reps`
                            : exercise.actualDuration !== undefined
                              ? `${exercise.actualDuration}s`
                              : '—'}
                        </span>
                      </div>
                    </div>

                    <div>
                      {isCompleted ? (
                        <span className="af-status-positive">
                          <CheckIcon className="h-3.5 w-3.5" />
                          Completed
                        </span>
                      ) : isSkipped ? (
                        <span className="af-status-caution">Skipped</span>
                      ) : isActive ? (
                        <span className="af-status-accent">Logging</span>
                      ) : (
                        <span className="af-meta">Tap to log</span>
                      )}
                    </div>
                  </div>

                  {/* Exercise Input Controls */}
                  {isActive && !isCompleted && !isSkipped && (
                    <div
                      className="mt-4 rounded-xl border border-hairline bg-canvas p-4"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h4 className="text-sm font-medium text-ink">Log performance</h4>
                        <p className="text-xs text-ink-muted">Saves automatically as you enter</p>
                      </div>

                      {exercise.plannedSets !== undefined && exercise.plannedReps !== undefined && (
                        <div className="mt-4 space-y-2">
                          <p className="text-xs font-medium text-ink-secondary">Sets</p>
                          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                            {Array.from({ length: repSets }, (_, i) => i + 1).map((setNum) => (
                              <div key={setNum}>
                                <label
                                  htmlFor={`set-${index}-${setNum}`}
                                  className="mb-1 block font-mono text-xs text-ink-muted"
                                >
                                  Set {setNum}
                                </label>
                                <input
                                  id={`set-${index}-${setNum}`}
                                  type="number"
                                  min={0}
                                  max={repReps * 2}
                                  value={
                                    entrySetReps[`${index}:${setNum}`] !== undefined
                                      ? entrySetReps[`${index}:${setNum}`]
                                      : exercise.actualSets && exercise.actualSets >= setNum
                                        ? exercise.actualReps || 0
                                        : 0
                                  }
                                  onChange={(e) => {
                                    const value = parseInt(e.target.value) || 0;
                                    setEntrySetReps((prev) => ({
                                      ...prev,
                                      [`${index}:${setNum}`]: value,
                                    }));
                                    setEntryReps((prev) => ({ ...prev, [index]: value }));
                                    completeSet(index, setNum, value);
                                  }}
                                  className="af-input text-center font-mono af-num"
                                  placeholder="Reps"
                                />
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {exercise.plannedDuration !== undefined && (
                        <div className="mt-4 space-y-2">
                          <label
                            htmlFor={`dur-${index}`}
                            className="block text-xs font-medium text-ink-secondary"
                          >
                            Duration (seconds)
                          </label>
                          <input
                            id={`dur-${index}`}
                            type="number"
                            min={0}
                            max={durSeconds * 2}
                            value={
                              entrySeconds[index] !== undefined
                                ? entrySeconds[index]
                                : exercise.actualDuration || 0
                            }
                            onChange={(e) => {
                              const value = parseInt(e.target.value) || 0;
                              setEntrySeconds((prev) => ({ ...prev, [index]: value }));
                              completeDurationExercise(index, value);
                            }}
                            className="af-input max-w-xs font-mono af-num"
                            placeholder="Seconds"
                          />
                        </div>
                      )}

                      <div className="mt-4">
                        <label
                          htmlFor={`notes-${index}`}
                          className="mb-1.5 block text-xs font-medium text-ink-secondary"
                        >
                          Notes (optional)
                        </label>
                        <textarea
                          id={`notes-${index}`}
                          value={
                            entryNotes[index] !== undefined
                              ? entryNotes[index]
                              : exercise.notes || ''
                          }
                          onChange={(e) => {
                            if (!workout) return;
                            const value = e.target.value;
                            setEntryNotes((prev) => ({ ...prev, [index]: value }));
                            const updatedExercises = withEntries([...workout.exercises], {
                              index,
                              notes: value,
                            });
                            saveController.schedule(workout._id, {
                              exercises: updatedExercises,
                            });
                          }}
                          className="af-input"
                          rows={2}
                          placeholder="Notes about this exercise"
                        />
                      </div>

                      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
                        <button
                          type="button"
                          onClick={() => completeExercise(index)}
                          disabled={isUpdating}
                          className="af-btn-primary"
                        >
                          {isUpdating ? 'Saving…' : 'Mark exercise done'}
                        </button>
                        <button
                          type="button"
                          onClick={() => skipExercise(index)}
                          disabled={isUpdating}
                          className="af-btn-secondary"
                        >
                          Skip exercise
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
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
