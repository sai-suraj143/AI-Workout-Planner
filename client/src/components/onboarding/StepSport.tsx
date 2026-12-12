import type { ChangeEvent } from 'react';
import { SportOption } from '../../types/fitnessProfile';
import type { StepProps } from '../../types/onboarding';
import SelectionCard from './SelectionCard';

const SPORT_OPTIONS: ReadonlyArray<{ value: SportOption; label: string; description?: string }> = [
  { value: 'none', label: 'None', description: 'General training with no specific sport' },
  { value: 'cricket', label: 'Cricket' },
  { value: 'football', label: 'Football' },
  { value: 'basketball', label: 'Basketball' },
  { value: 'tennis', label: 'Tennis' },
  { value: 'other', label: 'Other', description: 'Specify a sport below' },
];

const StepSport = ({ value, onChange }: StepProps) => {
  const handleSportChange = (sport: SportOption) => {
    onChange({ sport, sportName: sport === 'other' ? value.sportName : '' });
  };

  const needsSportName = value.sport === 'other';
  const sportNameMissing = needsSportName && value.sportName.trim() === '';

  return (
    <div className="space-y-6">
      <div>
        <h2 id="onboarding-sport-heading" className="text-xl font-medium tracking-tight text-ink">
          Are you training for a specific sport?
        </h2>
        <p className="mt-1.5 text-sm text-ink-secondary">
          Adds relevant conditioning and movement work alongside your main sessions
        </p>
      </div>

      <div
        role="radiogroup"
        aria-labelledby="onboarding-sport-heading"
        className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
      >
        {SPORT_OPTIONS.map((option) => (
          <SelectionCard
            key={option.value}
            name="onboarding-sport"
            value={option.value}
            label={option.label}
            description={option.description}
            checked={value.sport === option.value}
            onChange={handleSportChange}
          />
        ))}
      </div>

      {needsSportName ? (
        <div className="rounded-xl border border-hairline bg-canvas p-4">
          <label htmlFor="onboarding-sport-name" className="af-label">
            Sport name
          </label>
          <input
            id="onboarding-sport-name"
            type="text"
            value={value.sportName}
            onChange={(event: ChangeEvent<HTMLInputElement>) =>
              onChange({ sportName: event.target.value })
            }
            placeholder="Badminton, Rowing, Martial arts"
            maxLength={60}
            aria-required={true}
            aria-invalid={sportNameMissing ? true : undefined}
            aria-describedby={
              sportNameMissing ? 'onboarding-sport-name-error' : 'onboarding-sport-name-hint'
            }
            className={`af-input ${sportNameMissing ? 'af-input-error' : ''}`}
          />
          {sportNameMissing ? (
            <p id="onboarding-sport-name-error" className="af-field-error" role="alert">
              Enter the name of your sport
            </p>
          ) : (
            <p id="onboarding-sport-name-hint" className="af-hint">
              Required — sessions will incorporate this sport
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
};

export default StepSport;
