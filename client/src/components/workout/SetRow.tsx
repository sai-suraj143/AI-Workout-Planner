import { useState } from 'react';
import { CheckIcon } from '../icons';
import type { WorkoutSetLog } from '../../types/workoutLog';
import {
  parseOptionalDecimal,
  parseOptionalInteger,
  type SetSuggestion,
} from '../../utils/workoutSetHelpers';

export interface SetRowConfirmValues {
  weightKg?: number;
  actualReps?: number;
  durationSeconds?: number;
  rpe?: number;
  completed: boolean;
}

interface SetRowProps {
  exerciseId: string;
  set: WorkoutSetLog;
  mode: 'reps' | 'duration';
  suggestion?: SetSuggestion;
  disabled?: boolean;
  onChangeField: (
    setNumber: number,
    field: 'weightKg' | 'actualReps' | 'durationSeconds' | 'rpe',
    value: number | undefined,
  ) => void;
  onConfirmSet: (setNumber: number, values: SetRowConfirmValues) => void;
}

const isValidRpe = (value: number): boolean =>
  value >= 1 && value <= 10 && Number.isInteger(value * 2);

const formatSuggestionText = (
  suggestion: SetSuggestion | undefined,
  mode: 'reps' | 'duration',
): string | null => {
  if (!suggestion) return null;
  const parts: string[] = [];
  if (suggestion.weightKg !== undefined) parts.push(`${suggestion.weightKg} kg`);
  if (mode === 'duration' && suggestion.durationSeconds !== undefined) {
    parts.push(`${suggestion.durationSeconds}s`);
  } else if (mode === 'reps' && suggestion.actualReps !== undefined) {
    parts.push(`${suggestion.actualReps} reps`);
  }
  if (suggestion.rpe !== undefined) parts.push(`RPE ${suggestion.rpe}`);
  return parts.length > 0 ? parts.join(' · ') : null;
};

export const SetRow: React.FC<SetRowProps> = ({
  exerciseId,
  set,
  mode,
  suggestion,
  disabled = false,
  onChangeField,
  onConfirmSet,
}) => {
  const [weightDraft, setWeightDraft] = useState<string | null>(null);
  const [primaryDraft, setPrimaryDraft] = useState<string | null>(null);
  const [rpeDraft, setRpeDraft] = useState<string | null>(null);
  const [clearedFields, setClearedFields] = useState<{
    weightKg?: boolean;
    primary?: boolean;
    rpe?: boolean;
  }>({});

  const weightId = `set-${exerciseId}-${set.setNumber}-weight`;
  const primaryId = `set-${exerciseId}-${set.setNumber}-${mode}`;
  const rpeId = `set-${exerciseId}-${set.setNumber}-rpe`;

  const storedPrimary = mode === 'duration' ? set.durationSeconds : set.actualReps;
  const suggestedPrimary =
    mode === 'duration' ? suggestion?.durationSeconds : suggestion?.actualReps;

  const showWeightSuggestion =
    !set.completed &&
    set.weightKg === undefined &&
    !clearedFields.weightKg &&
    suggestion?.weightKg !== undefined;
  const showPrimarySuggestion =
    !set.completed &&
    storedPrimary === undefined &&
    !clearedFields.primary &&
    suggestedPrimary !== undefined;
  const showRpeSuggestion =
    !set.completed &&
    set.rpe === undefined &&
    !clearedFields.rpe &&
    suggestion?.rpe !== undefined;

  const hasUnconfirmedSuggestion =
    showWeightSuggestion || showPrimarySuggestion || showRpeSuggestion;

  const displayedWeight =
    weightDraft !== null
      ? weightDraft
      : set.weightKg !== undefined
        ? String(set.weightKg)
        : showWeightSuggestion
          ? String(suggestion!.weightKg)
          : '';

  const displayedPrimary =
    primaryDraft !== null
      ? primaryDraft
      : storedPrimary !== undefined
        ? String(storedPrimary)
        : showPrimarySuggestion
          ? String(suggestedPrimary)
          : '';

  const displayedRpe =
    rpeDraft !== null
      ? rpeDraft
      : set.rpe !== undefined
        ? String(set.rpe)
        : showRpeSuggestion
          ? String(suggestion!.rpe)
          : '';

  const parsedRpe = parseOptionalDecimal(displayedRpe);
  const rpeError =
    displayedRpe.trim() !== '' && (parsedRpe === undefined || !isValidRpe(parsedRpe))
      ? 'RPE must be 1–10 in 0.5 steps'
      : null;

  const suggestionSummary = formatSuggestionText(suggestion, mode);

  const handleWeightChange = (raw: string) => {
    if (raw.trim() === '') {
      setWeightDraft(null);
      setClearedFields((prev) => ({ ...prev, weightKg: true }));
      onChangeField(set.setNumber, 'weightKg', undefined);
      return;
    }

    setClearedFields((prev) => ({ ...prev, weightKg: false }));
    const parsed = parseOptionalDecimal(raw);
    if (parsed !== undefined && parsed >= 0 && parsed <= 500) {
      const endsWithDecimal = raw.endsWith('.') || raw.endsWith(',');
      setWeightDraft(endsWithDecimal ? raw : null);
      onChangeField(set.setNumber, 'weightKg', parsed);
    } else {
      setWeightDraft(raw);
    }
  };

  const handlePrimaryChange = (raw: string) => {
    const field = mode === 'duration' ? 'durationSeconds' : 'actualReps';
    const max = mode === 'duration' ? 7200 : 100;

    if (raw.trim() === '') {
      setPrimaryDraft(null);
      setClearedFields((prev) => ({ ...prev, primary: true }));
      onChangeField(set.setNumber, field, undefined);
      return;
    }

    setClearedFields((prev) => ({ ...prev, primary: false }));
    const parsed = parseOptionalInteger(raw);
    if (parsed !== undefined && parsed >= 0 && parsed <= max) {
      setPrimaryDraft(null);
      onChangeField(set.setNumber, field, parsed);
    } else {
      setPrimaryDraft(raw);
    }
  };

  const handleRpeChange = (raw: string) => {
    if (raw.trim() === '') {
      setRpeDraft(null);
      setClearedFields((prev) => ({ ...prev, rpe: true }));
      onChangeField(set.setNumber, 'rpe', undefined);
      return;
    }

    setClearedFields((prev) => ({ ...prev, rpe: false }));
    const parsed = parseOptionalDecimal(raw);
    if (parsed !== undefined && isValidRpe(parsed)) {
      const endsWithDecimal = raw.endsWith('.') || raw.endsWith(',');
      setRpeDraft(endsWithDecimal ? raw : null);
      onChangeField(set.setNumber, 'rpe', parsed);
    } else {
      setRpeDraft(raw);
    }
  };

  const handleDoneClick = () => {
    const nextWeight = parseOptionalDecimal(displayedWeight);
    const nextPrimary = parseOptionalInteger(displayedPrimary);
    const nextRpe =
      parsedRpe !== undefined && isValidRpe(parsedRpe) ? parsedRpe : undefined;

    onConfirmSet(set.setNumber, {
      ...(nextWeight !== undefined && nextWeight >= 0 && nextWeight <= 500
        ? { weightKg: nextWeight }
        : {}),
      ...(mode === 'reps' && nextPrimary !== undefined && nextPrimary >= 0 && nextPrimary <= 100
        ? { actualReps: nextPrimary }
        : {}),
      ...(mode === 'duration' &&
      nextPrimary !== undefined &&
      nextPrimary >= 0 &&
      nextPrimary <= 7200
        ? { durationSeconds: nextPrimary }
        : {}),
      ...(nextRpe !== undefined ? { rpe: nextRpe } : {}),
      completed: !set.completed,
    });
  };

  return (
    <div
      className={`rounded-xl border p-3.5 transition-colors duration-150 ${
        set.completed
          ? 'border-positive/30 bg-positive-tint/40'
          : 'border-hairline bg-surface'
      }`}
    >
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs font-medium text-ink af-num">
            Set {set.setNumber}
          </span>
          {set.targetReps !== undefined && (
            <span className="af-meta af-num">Target {set.targetReps} reps</span>
          )}
          {hasUnconfirmedSuggestion && (
            <span className="af-status-neutral">
              Suggested{suggestionSummary ? ` (${suggestionSummary})` : ''}
            </span>
          )}
        </div>
        {set.completed && (
          <span className="af-status-positive">
            <CheckIcon className="h-3 w-3" />
            Done
          </span>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:items-end">
        <div>
          <label htmlFor={weightId} className="af-label">
            Weight (kg)
          </label>
          <input
            id={weightId}
            type="text"
            inputMode="decimal"
            disabled={disabled}
            value={displayedWeight}
            onChange={(e) => handleWeightChange(e.target.value)}
            onBlur={() => setWeightDraft(null)}
            placeholder="—"
            className="af-input font-mono af-num"
          />
        </div>

        <div>
          <label htmlFor={primaryId} className="af-label">
            {mode === 'duration' ? 'Seconds' : 'Reps'}
          </label>
          <input
            id={primaryId}
            type="text"
            inputMode="decimal"
            disabled={disabled}
            value={displayedPrimary}
            onChange={(e) => handlePrimaryChange(e.target.value)}
            onBlur={() => setPrimaryDraft(null)}
            placeholder={
              set.targetReps !== undefined ? String(set.targetReps) : '—'
            }
            className="af-input font-mono af-num"
          />
        </div>

        <div>
          <label htmlFor={rpeId} className="af-label">
            RPE (optional)
          </label>
          <input
            id={rpeId}
            type="text"
            inputMode="decimal"
            disabled={disabled}
            value={displayedRpe}
            onChange={(e) => handleRpeChange(e.target.value)}
            onBlur={() => setRpeDraft(null)}
            placeholder="1–10"
            className={`af-input font-mono af-num ${rpeError ? 'af-input-error' : ''}`}
          />
        </div>

        <div className="flex items-end">
          <button
            type="button"
            disabled={disabled || Boolean(rpeError)}
            aria-pressed={set.completed}
            onClick={handleDoneClick}
            className={`w-full ${set.completed ? 'af-btn-primary' : 'af-btn-secondary'}`}
          >
            <CheckIcon className="h-4 w-4" />
            <span>{set.completed ? 'Done' : 'Mark done'}</span>
          </button>
        </div>
      </div>

      {rpeError && (
        <p className="af-field-error" role="alert">
          {rpeError}
        </p>
      )}
    </div>
  );
};
