import { useState, type FormEvent } from 'react';
import type { Exercise } from '../../types/workoutDay';
import { planErrorMessage, useSubstituteExercise } from '../../services/planService';
import { AlertIcon } from '../icons';
import { formatSeconds, titleCase } from './format';

interface ExerciseCardProps {
  exercise: Exercise;
  planId: string;
  dayIndex: number;
  exerciseIndex: number;
}

const replacementReasons = [
  { value: 'equipment_unavailable', label: 'Equipment unavailable' },
  { value: 'dont_prefer', label: "Don't prefer" },
  { value: 'too_difficult', label: 'Too difficult' },
  { value: 'too_easy', label: 'Too easy' },
  { value: 'different_variation', label: 'Different variation' },
  { value: 'other', label: 'Other' },
] as const;

/**
 * One exercise inside a workout day: name, monospace prescription, rest,
 * equipment, instructions and any safety note.
 */
export const ExerciseCard = ({
  exercise,
  planId,
  dayIndex,
  exerciseIndex,
}: ExerciseCardProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const [reason, setReason] =
    useState<(typeof replacementReasons)[number]['value']>('equipment_unavailable');
  const [notes, setNotes] = useState('');
  const substituteMutation = useSubstituteExercise();

  const prescription: string[] = [];

  if (exercise.sets && exercise.reps) {
    prescription.push(`${exercise.sets} × ${exercise.reps} reps`);
  } else if (exercise.sets) {
    prescription.push(`${exercise.sets} sets`);
  } else if (exercise.reps) {
    prescription.push(`${exercise.reps} reps`);
  }

  if (exercise.durationSeconds !== undefined) {
    prescription.push(formatSeconds(exercise.durationSeconds));
  }

  if (exercise.restSeconds > 0) {
    prescription.push(`${formatSeconds(exercise.restSeconds)} rest`);
  }

  const meta: string[] = [titleCase(exercise.category)];
  if (exercise.muscleGroup) meta.push(titleCase(exercise.muscleGroup));
  if (exercise.equipment) meta.push(titleCase(exercise.equipment));
  if (exercise.intensity) meta.push(`${titleCase(exercise.intensity)} intensity`);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    try {
      await substituteMutation.mutateAsync({
        planId,
        dayIndex,
        exerciseIndex,
        reason,
        notes: notes.trim() || undefined,
      });
      setIsOpen(false);
      setNotes('');
    } catch {
      // The error is surfaced inline below.
    }
  };

  return (
    <>
      <li className="rounded-xl border border-hairline bg-canvas p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <h4 className="text-sm font-medium text-ink">{exercise.name}</h4>
              <p className="text-xs text-ink-muted">{meta.join(' · ')}</p>
            </div>

            {prescription.length > 0 && (
              <p className="mt-1.5 font-mono text-xs font-medium text-accent-ink af-num">
                {prescription.join(' · ')}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={() => setIsOpen(true)}
            className="af-btn-secondary h-8 px-3 text-xs"
          >
            Replace
          </button>
        </div>

        <p className="mt-2.5 text-sm leading-relaxed text-ink-secondary">{exercise.instructions}</p>

        {exercise.safetyNotes && (
          <p className="mt-3 flex items-start gap-2 rounded-lg bg-caution-tint px-3 py-2 text-xs leading-relaxed text-caution">
            <AlertIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              <span className="font-medium">Safety: </span>
              {exercise.safetyNotes}
            </span>
          </p>
        )}

        {exercise.alternatives && exercise.alternatives.length > 0 && (
          <p className="mt-2.5 text-xs text-ink-muted">
            <span className="font-medium text-ink-secondary">Alternatives: </span>
            {exercise.alternatives.join(', ')}
          </p>
        )}
      </li>

      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4"
          onClick={() => setIsOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-hairline bg-surface p-6 shadow-[0_8px_24px_rgba(28,25,23,0.12)]"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-medium text-ink">Replace exercise</h3>
            <p className="mt-1 text-sm text-ink-secondary">
              Find an alternative for {exercise.name}
            </p>

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <div>
                <label htmlFor={`reason-${exerciseIndex}`} className="af-label">
                  Reason
                </label>
                <select
                  id={`reason-${exerciseIndex}`}
                  value={reason}
                  onChange={(event) =>
                    setReason(event.target.value as (typeof replacementReasons)[number]['value'])
                  }
                  className="af-input"
                >
                  {replacementReasons.map((entry) => (
                    <option key={entry.value} value={entry.value}>
                      {entry.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor={`notes-${exerciseIndex}`} className="af-label">
                  Notes (optional)
                </label>
                <textarea
                  id={`notes-${exerciseIndex}`}
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  maxLength={300}
                  rows={4}
                  placeholder="Context for the replacement"
                  className="af-input"
                />
              </div>

              {substituteMutation.error && (
                <div className="af-alert-error">
                  {planErrorMessage(
                    substituteMutation.error,
                    'We could not find a replacement for this exercise.',
                  )}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="af-btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={substituteMutation.isPending}
                  className="af-btn-primary"
                >
                  {substituteMutation.isPending ? 'Finding replacement…' : 'Find replacement'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
