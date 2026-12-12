import { useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import type { StepProps } from '../../types/onboarding';
import SelectionCard from './SelectionCard';
import { XIcon } from '../icons';

const ACTIVITY_OPTIONS = [
  'Strength training',
  'Cardio',
  'Walking',
  'Running',
  'Cycling',
  'Mobility',
  'Bodyweight training',
  'Sports',
  'HIIT',
  'Yoga',
  'Pilates',
  'Dance',
  'Swimming',
] as const;

const COMMON_EXERCISES = [
  'Burpees',
  'Jumping jacks',
  'Push-ups',
  'Pull-ups',
  'Squats',
  'Lunges',
  'Plank',
  'Sit-ups',
] as const;

const toggleFrom = (list: string[], item: string): string[] =>
  list.includes(item) ? list.filter((entry) => entry !== item) : [...list, item];

const StepPreferences = ({ value, onChange }: StepProps) => {
  const [exerciseToAdd, setExerciseToAdd] = useState('');

  const handleAddExercise = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = exerciseToAdd.trim();
    if (!name) return;

    const alreadyExcluded = value.excludedExercises.some(
      (entry) => entry.toLowerCase() === name.toLowerCase(),
    );
    if (!alreadyExcluded) {
      onChange({ excludedExercises: [...value.excludedExercises, name] });
    }
    setExerciseToAdd('');
  };

  const handleRemoveExercise = (item: string) => {
    onChange({ excludedExercises: value.excludedExercises.filter((entry) => entry !== item) });
  };

  return (
    <div className="space-y-6">
      <div>
        <h2
          id="onboarding-activities-heading"
          className="text-xl font-medium tracking-tight text-ink"
        >
          Training preferences
        </h2>
        <p className="mt-1.5 text-sm text-ink-secondary">
          Highlight activities you enjoy and movements to leave out
        </p>
      </div>

      <section className="space-y-3">
        <h3 id="onboarding-activities-label" className="text-base font-medium text-ink">
          Preferred activities
        </h3>
        <p className="text-sm text-ink-secondary">Optional — select any that apply</p>

        <div
          role="group"
          aria-labelledby="onboarding-activities-label"
          className="flex flex-wrap gap-2"
        >
          {ACTIVITY_OPTIONS.map((activity) => (
            <SelectionCard
              key={activity}
              type="checkbox"
              name="onboarding-activities"
              variant="chip"
              value={activity}
              label={activity}
              checked={value.preferredActivities.includes(activity)}
              onChange={(selected) =>
                onChange({ preferredActivities: toggleFrom(value.preferredActivities, selected) })
              }
            />
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h3 id="onboarding-exclusions-heading" className="text-base font-medium text-ink">
          Exercises to exclude
        </h3>
        <p className="text-sm text-ink-secondary">
          Optional — excluded movements will not appear in your plans
        </p>

        <div
          role="group"
          aria-labelledby="onboarding-exclusions-heading"
          className="flex flex-wrap gap-2"
        >
          {COMMON_EXERCISES.map((exercise) => (
            <SelectionCard
              key={exercise}
              type="checkbox"
              name="onboarding-exclusions"
              variant="chip"
              value={exercise}
              label={exercise}
              checked={value.excludedExercises.includes(exercise)}
              onChange={(selected) =>
                onChange({ excludedExercises: toggleFrom(value.excludedExercises, selected) })
              }
            />
          ))}
        </div>

        <form
          onSubmit={handleAddExercise}
          className="rounded-xl border border-dashed border-hairline-strong bg-canvas p-4"
        >
          <label htmlFor="custom-exclusion" className="af-label">
            Add exercise to exclude
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="custom-exclusion"
              type="text"
              value={exerciseToAdd}
              onChange={(event: ChangeEvent<HTMLInputElement>) =>
                setExerciseToAdd(event.target.value)
              }
              placeholder="Barbell bench press"
              maxLength={80}
              className="af-input sm:flex-1"
            />
            <button
              type="submit"
              disabled={exerciseToAdd.trim() === ''}
              className="af-btn-secondary shrink-0"
            >
              Add
            </button>
          </div>

          {value.excludedExercises.length > 0 ? (
            <ul className="mt-3 flex flex-wrap gap-2">
              {value.excludedExercises.map((exercise) => (
                <li key={exercise}>
                  <button
                    type="button"
                    onClick={() => handleRemoveExercise(exercise)}
                    className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-hairline-strong bg-surface px-2.5 py-1 text-xs font-medium text-ink-secondary transition-colors duration-150 hover:bg-raised hover:text-ink focus-visible:ring-2 focus-visible:ring-accent/30 focus-visible:outline-none"
                  >
                    <span className="truncate">{exercise}</span>
                    <XIcon className="h-3.5 w-3.5 text-ink-muted" />
                    <span className="sr-only">Stop excluding {exercise}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="af-hint">Nothing excluded yet</p>
          )}
        </form>
      </section>
    </div>
  );
};

export default StepPreferences;
