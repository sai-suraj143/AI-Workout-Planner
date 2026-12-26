import { CheckIcon } from '../icons';
import {
  SKIP_REASONS,
  SKIP_REASON_LABELS,
  type SkipReason,
  type WorkoutExerciseLog,
  type WorkoutSetLog,
} from '../../types/workoutLog';
import type { CoachingRecommendation } from '../../types/coaching';
import { formatCoachingTargetLabel } from '../../services/coachingService';
import {
  countCompletedSets,
  getDisplaySets,
  getSetSuggestion,
} from '../../utils/workoutSetHelpers';
import { SetRow, type SetRowConfirmValues } from './SetRow';

interface ExerciseLoggerProps {
  exercise: WorkoutExerciseLog;
  previousExercise?: WorkoutExerciseLog;
  recommendation?: CoachingRecommendation;
  isActive: boolean;
  isSaving?: boolean;
  onSelect: () => void;
  onUpdateSets: (exerciseId: string, nextSets: WorkoutSetLog[]) => void;
  onChangeSkipReason: (exerciseId: string, reason: SkipReason | undefined) => void;
  onTogglePain: (exerciseId: string, painReported: boolean) => void;
  onChangeNotes: (exerciseId: string, notes: string) => void;
  onCompleteExercise: (exerciseId: string) => void;
  onSkipExercise: (exerciseId: string) => void;
  onResumeExercise: (exerciseId: string) => void;
}

export const ExerciseLogger: React.FC<ExerciseLoggerProps> = ({
  exercise,
  previousExercise,
  recommendation,
  isActive,
  isSaving = false,
  onSelect,
  onUpdateSets,
  onChangeSkipReason,
  onTogglePain,
  onChangeNotes,
  onCompleteExercise,
  onSkipExercise,
  onResumeExercise,
}) => {
  const isCompleted = exercise.completed;
  const isSkipped = exercise.skipped;
  const mode: 'reps' | 'duration' =
    exercise.plannedDuration !== undefined && exercise.plannedReps === undefined
      ? 'duration'
      : 'reps';

  const sets = getDisplaySets(exercise);
  const completedSetsCount = countCompletedSets(sets);

  const handleChangeSetField = (
    setNumber: number,
    field: 'weightKg' | 'actualReps' | 'durationSeconds' | 'rpe',
    value: number | undefined,
  ) => {
    const nextSets = sets.map((set) => {
      if (set.setNumber !== setNumber) return set;
      const updated: WorkoutSetLog = { ...set };
      if (value === undefined) {
        delete updated[field];
      } else {
        updated[field] = value;
      }
      return updated;
    });
    onUpdateSets(exercise._id, nextSets);
  };

  const handleConfirmSet = (setNumber: number, values: SetRowConfirmValues) => {
    const nextSets = sets.map((set) => {
      if (set.setNumber !== setNumber) return set;
      const updated: WorkoutSetLog = {
        setNumber: set.setNumber,
        ...(set.targetReps !== undefined ? { targetReps: set.targetReps } : {}),
        ...(set.targetWeightKg !== undefined ? { targetWeightKg: set.targetWeightKg } : {}),
        ...(values.weightKg !== undefined ? { weightKg: values.weightKg } : {}),
        ...(values.actualReps !== undefined ? { actualReps: values.actualReps } : {}),
        ...(values.durationSeconds !== undefined
          ? { durationSeconds: values.durationSeconds }
          : {}),
        ...(values.rpe !== undefined ? { rpe: values.rpe } : {}),
        completed: values.completed,
        ...(values.completed ? { loggedAt: new Date().toISOString() } : {}),
      };
      return updated;
    });
    onUpdateSets(exercise._id, nextSets);
  };

  const handleAddSet = () => {
    if (sets.length >= 20) return;
    const nextSetNumber = sets.reduce((max, s) => Math.max(max, s.setNumber), 0) + 1;
    const nextSets: WorkoutSetLog[] = [
      ...sets,
      {
        setNumber: nextSetNumber,
        ...(exercise.plannedReps !== undefined ? { targetReps: exercise.plannedReps } : {}),
        completed: false,
      },
    ];
    onUpdateSets(exercise._id, nextSets);
  };

  const skipReasonId = `skip-reason-${exercise._id}`;
  const painId = `pain-${exercise._id}`;
  const notesId = `notes-${exercise._id}`;

  return (
    <div
      onClick={() => !isCompleted && !isSkipped && onSelect()}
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
              Sets done: {completedSetsCount}/{sets.length}
            </span>
            {exercise.painReported && (
              <span className="text-negative">Pain reported</span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {isCompleted ? (
            <span className="af-status-positive">
              <CheckIcon className="h-3.5 w-3.5" />
              Completed
            </span>
          ) : isSkipped ? (
            <>
              <span className="af-status-caution">
                Skipped
                {exercise.skipReason ? ` · ${SKIP_REASON_LABELS[exercise.skipReason]}` : ''}
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onResumeExercise(exercise._id);
                }}
                className="af-btn-secondary h-8 px-2.5 text-xs"
              >
                Resume
              </button>
            </>
          ) : isActive ? (
            <span className="af-status-accent">Logging</span>
          ) : (
            <span className="af-meta">Tap to log</span>
          )}
        </div>
      </div>

      {recommendation && (
        <div
          className={`mt-3 rounded-xl border px-3.5 py-2.5 text-xs ${
            recommendation.action === 'pain_stop'
              ? 'border-negative/25 bg-negative-tint text-negative'
              : recommendation.action === 'increase_load'
                ? 'border-positive/25 bg-positive-tint/60 text-ink'
                : recommendation.action === 'reduce_load'
                  ? 'border-caution/25 bg-caution-tint/60 text-ink'
                  : 'border-hairline bg-canvas text-ink-secondary'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono font-medium af-num">
              {formatCoachingTargetLabel(recommendation)}
            </span>
            {recommendation.estimatedOneRepMaxKg !== undefined && (
              <span className="af-meta af-num">
                Est. 1RM: {recommendation.estimatedOneRepMaxKg} kg (trend estimate)
              </span>
            )}
          </div>
          <p className="mt-1 leading-relaxed">{recommendation.reason}</p>
        </div>
      )}

      {isActive && !isCompleted && !isSkipped && (
        <div
          className="mt-4 rounded-xl border border-hairline bg-canvas p-4"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h4 className="text-sm font-medium text-ink">Log sets</h4>
            <p className="text-xs text-ink-muted">
              {previousExercise
                ? 'Last session pre-filled as suggestions (saved when edited or marked done)'
                : 'A set counts only when marked done'}
            </p>
          </div>

          <div className="mt-3 space-y-2.5">
            {sets.map((set) => (
              <SetRow
                key={set.setNumber}
                exerciseId={exercise._id}
                set={set}
                mode={mode}
                suggestion={getSetSuggestion(previousExercise, set.setNumber)}
                onChangeField={handleChangeSetField}
                onConfirmSet={handleConfirmSet}
              />
            ))}
          </div>

          {sets.length < 20 && (
            <div className="mt-3">
              <button
                type="button"
                onClick={handleAddSet}
                className="af-btn-secondary h-9 text-xs"
              >
                + Add set
              </button>
            </div>
          )}

          <div className="mt-4 grid gap-4 border-t border-hairline pt-4 sm:grid-cols-2">
            <div>
              <label htmlFor={skipReasonId} className="af-label">
                Skip reason (optional)
              </label>
              <select
                id={skipReasonId}
                value={exercise.skipReason ?? ''}
                onChange={(e) => {
                  const value = e.target.value;
                  onChangeSkipReason(
                    exercise._id,
                    value ? (value as SkipReason) : undefined,
                  );
                }}
                className="af-input"
              >
                <option value="">None selected</option>
                {SKIP_REASONS.map((reason) => (
                  <option key={reason} value={reason}>
                    {SKIP_REASON_LABELS[reason]}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-end pb-1">
              <label
                htmlFor={painId}
                className="inline-flex cursor-pointer items-center gap-2.5 text-sm font-medium text-ink"
              >
                <input
                  id={painId}
                  type="checkbox"
                  checked={Boolean(exercise.painReported)}
                  onChange={(e) => onTogglePain(exercise._id, e.target.checked)}
                  className="h-4 w-4 rounded border-hairline-strong text-accent focus:ring-accent/40"
                />
                <span>Pain or discomfort reported</span>
              </label>
            </div>
          </div>

          <div className="mt-4">
            <label htmlFor={notesId} className="af-label">
              Notes (optional)
            </label>
            <textarea
              id={notesId}
              value={exercise.notes ?? ''}
              onChange={(e) => onChangeNotes(exercise._id, e.target.value)}
              className="af-input"
              rows={2}
              placeholder="Notes about this exercise"
            />
          </div>

          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
            <button
              type="button"
              onClick={() => onCompleteExercise(exercise._id)}
              disabled={isSaving}
              className="af-btn-primary"
            >
              {isSaving ? 'Saving…' : 'Mark exercise done'}
            </button>
            <button
              type="button"
              onClick={() => onSkipExercise(exercise._id)}
              disabled={isSaving}
              className="af-btn-secondary"
            >
              Skip exercise
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
