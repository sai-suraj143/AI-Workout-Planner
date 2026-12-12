import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useWorkoutHistory, useWorkout } from '../services/workoutLogService';
import { formatDate } from '../components/planner/format';
import { CheckIcon, SpinnerIcon, XIcon } from '../components/icons';

const elapsedMinutes = (
  startedAt: Date | string | undefined,
  completedAt?: Date | string | null,
): number => {
  if (!startedAt) return 0;
  const start = new Date(startedAt).getTime();
  const end = completedAt ? new Date(completedAt).getTime() : Date.now();
  if (Number.isNaN(start) || Number.isNaN(end)) return 0;
  return Math.max(0, Math.floor((end - start) / 60000));
};

const workoutDuration = (
  actualDuration: number | undefined,
  startedAt: Date | string | undefined,
  completedAt?: Date | string | null,
): number =>
  actualDuration && actualDuration > 0
    ? actualDuration
    : elapsedMinutes(startedAt, completedAt);

const StatusBadge = ({ status }: { status: string }) => {
  if (status === 'completed') {
    return (
      <span className="af-status-positive">
        <CheckIcon className="h-3.5 w-3.5" />
        Completed
      </span>
    );
  }
  if (status === 'abandoned') {
    return <span className="af-status-caution">Abandoned</span>;
  }
  return <span className="af-status-accent">In progress</span>;
};

const History: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { data: workoutLogs = [], isLoading, error } = useWorkoutHistory();
  const requestedWorkoutId =
    (location.state as { openWorkoutId?: string } | null)?.openWorkoutId ?? null;
  const [selectedWorkoutId, setSelectedWorkoutId] = useState<string | null>(requestedWorkoutId);

  const { data: detailData } = useWorkout(selectedWorkoutId ?? '');

  const handleSelectWorkout = (workoutId: string) => {
    setSelectedWorkoutId(workoutId);
  };

  const handleCloseDetail = () => {
    setSelectedWorkoutId(null);
    navigate('/history', { replace: true, state: undefined });
  };

  if (isLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-ink-secondary">
        <SpinnerIcon className="mr-2 h-4 w-4 text-ink-muted" />
        <span className="text-sm">Loading workout history</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto max-w-xl py-12">
        <div className="af-card p-6 text-center">
          <p className="text-sm text-negative">
            Error loading history: {error instanceof Error ? error.message : 'Unknown error'}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="af-btn-secondary mt-4"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (workoutLogs.length === 0) {
    return (
      <div className="af-enter space-y-6">
        <header className="border-b border-hairline pb-6">
          <p className="text-sm font-medium text-accent-ink">Logbook</p>
          <h1 className="mt-1 text-3xl font-medium tracking-tight text-ink">Workout history</h1>
          <p className="mt-2 text-sm text-ink-secondary">
            Completed and abandoned sessions appear here with exercise-by-exercise logs.
          </p>
        </header>

        <div className="af-panel text-center">
          <p className="text-sm font-medium text-ink">No sessions logged yet</p>
          <p className="mt-1 text-sm text-ink-secondary">
            Start your first workout from the planner to record sets, duration, and notes.
          </p>
          <div className="mt-5">
            <Link to="/planner" className="af-btn-primary">
              Open planner
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="af-enter space-y-6">
      <header className="border-b border-hairline pb-6">
        <p className="text-sm font-medium text-accent-ink">Logbook</p>
        <h1 className="mt-1 text-3xl font-medium tracking-tight text-ink">Workout history</h1>
        <p className="mt-2 text-sm text-ink-secondary">
          Review past sessions and compare planned targets with what you logged.
        </p>
      </header>

      {/* Workout Detail Modal */}
      {selectedWorkoutId && detailData && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4"
          onClick={handleCloseDetail}
        >
          <div
            className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-hairline bg-surface p-6 shadow-[0_8px_24px_rgba(28,25,23,0.12)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-hairline pb-4">
              <div>
                <div className="flex items-center gap-2.5">
                  <h2 className="text-lg font-medium text-ink">
                    {detailData.dayName.charAt(0).toUpperCase() + detailData.dayName.slice(1)} session
                  </h2>
                  <StatusBadge status={detailData.status} />
                </div>
                <p className="mt-1 text-sm text-ink-secondary">{detailData.focus}</p>
              </div>
              <button
                type="button"
                onClick={handleCloseDetail}
                className="af-icon-button"
                aria-label="Close session details"
              >
                <XIcon />
              </button>
            </div>

            <dl className="mt-4 grid grid-cols-3 gap-4 border-b border-hairline pb-4">
              <div>
                <dt className="text-xs text-ink-muted">Date</dt>
                <dd className="mt-1 font-mono text-sm text-ink af-num">
                  {formatDate(detailData.workoutDate)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">Planned duration</dt>
                <dd className="mt-1 font-mono text-sm text-ink af-num">
                  {detailData.plannedDuration} min
                </dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">Actual duration</dt>
                <dd className="mt-1 font-mono text-sm text-ink af-num">
                  {workoutDuration(
                    detailData.actualDuration,
                    detailData.startedAt,
                    detailData.completedAt,
                  )}{' '}
                  min
                </dd>
              </div>
            </dl>

            {detailData.notes && (
              <div className="mt-4 rounded-xl border border-hairline bg-canvas p-3">
                <p className="text-xs font-medium text-ink-muted">Session notes</p>
                <p className="mt-1 text-sm text-ink-secondary">{detailData.notes}</p>
              </div>
            )}

            <div className="mt-5">
              <h3 className="mb-3 text-sm font-medium text-ink">Exercise performance</h3>
              {detailData.exercises.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="min-w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-hairline text-xs text-ink-muted">
                        <th className="pb-2.5 pr-4 font-medium">Exercise</th>
                        <th className="pb-2.5 pr-4 font-medium">Planned</th>
                        <th className="pb-2.5 pr-4 font-medium">Actual</th>
                        <th className="pb-2.5 pr-4 font-medium">Status</th>
                        <th className="pb-2.5 font-medium">Notes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-hairline">
                      {detailData.exercises.map((exercise) => (
                        <tr key={exercise._id}>
                          <td className="py-3 pr-4 font-medium text-ink">
                            {exercise.exerciseName}
                          </td>
                          <td className="py-3 pr-4 font-mono text-xs text-ink-secondary af-num">
                            {exercise.plannedSets !== undefined && exercise.plannedReps !== undefined
                              ? `${exercise.plannedSets} × ${exercise.plannedReps}`
                              : exercise.plannedDuration !== undefined
                                ? `${exercise.plannedDuration}s`
                                : '—'}
                          </td>
                          <td className="py-3 pr-4 font-mono text-xs text-ink-secondary af-num">
                            {exercise.actualSets !== undefined && exercise.actualReps !== undefined
                              ? `${exercise.actualSets} × ${exercise.actualReps}`
                              : exercise.actualDuration !== undefined
                                ? `${exercise.actualDuration}s`
                                : exercise.completed
                                  ? 'Done'
                                  : exercise.skipped
                                    ? 'Skipped'
                                    : '—'}
                          </td>
                          <td className="py-3 pr-4">
                            {exercise.completed ? (
                              <span className="af-status-positive">Completed</span>
                            ) : exercise.skipped ? (
                              <span className="af-status-caution">Skipped</span>
                            ) : (
                              <span className="af-status-neutral">Pending</span>
                            )}
                          </td>
                          <td className="py-3 text-xs text-ink-secondary">
                            {exercise.notes || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="py-4 text-center text-sm text-ink-muted">
                  No exercises recorded for this workout.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Workout History List */}
      <ul className="space-y-3">
        {workoutLogs.map((workout) => {
          const isSelected = selectedWorkoutId === workout._id;
          const duration = workoutDuration(
            workout.actualDuration,
            workout.startedAt,
            workout.completedAt,
          );
          return (
            <li key={workout._id}>
              <button
                type="button"
                onClick={() => handleSelectWorkout(workout._id)}
                className={`flex w-full items-center justify-between gap-4 rounded-2xl border p-5 text-left transition-colors duration-150 ${
                  isSelected
                    ? 'border-hairline-strong border-l-2 border-l-accent bg-surface'
                    : 'border-hairline bg-surface hover:bg-raised/40'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="text-base font-medium text-ink">
                      {workout.dayName.charAt(0).toUpperCase() + workout.dayName.slice(1)} workout
                    </span>
                    <StatusBadge status={workout.status} />
                  </div>
                  <p className="mt-1 truncate text-sm text-ink-secondary">{workout.focus}</p>
                </div>

                <div className="shrink-0 text-right">
                  <p className="font-mono text-sm font-medium text-ink af-num">{duration} min</p>
                  <p className="mt-1 font-mono text-xs text-ink-muted af-num">
                    {formatDate(workout.workoutDate)}
                  </p>
                </div>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
};

export default History;
