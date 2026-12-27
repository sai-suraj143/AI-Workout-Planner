import type { InjuryArea } from '../../types/fitnessProfile';
import type { StepProps } from '../../types/onboarding';

const INJURY_AREA_OPTIONS: ReadonlyArray<{ value: InjuryArea; label: string }> = [
  { value: 'lower_back', label: 'Lower back' },
  { value: 'shoulder', label: 'Shoulder' },
  { value: 'knee', label: 'Knee' },
  { value: 'wrist_elbow', label: 'Wrist or elbow' },
  { value: 'hip_ankle', label: 'Hip or ankle' },
  { value: 'neck', label: 'Neck' },
  { value: 'other', label: 'Other area' },
];

const StepInjuryScreening = ({ value, onChange }: StepProps) => {
  const screening = value.injuryScreening;

  const setScreening = (patch: Partial<typeof screening>) => {
    onChange({ injuryScreening: { ...screening, ...patch } });
  };

  const toggleArea = (area: InjuryArea) => {
    const exists = screening.areas.includes(area);
    const nextAreas = exists
      ? screening.areas.filter((item) => item !== area)
      : [...screening.areas, area];
    setScreening({ areas: nextAreas });
  };

  return (
    <div className="space-y-5">
      <fieldset className="space-y-3">
        <legend className="af-label">
          Do you currently have an injury or persistent joint pain?
        </legend>
        <div className="grid gap-3 sm:grid-cols-2">
          <button
            type="button"
            aria-pressed={screening.hasCurrentInjury === false}
            onClick={() =>
              setScreening({
                hasCurrentInjury: false,
                areas: [],
                redFlagSymptoms: false,
                notes: '',
              })
            }
            className={`rounded-xl border px-4 py-3 text-left text-sm font-medium transition-colors duration-150 ${
              screening.hasCurrentInjury === false
                ? 'border-accent bg-accent-tint text-ink'
                : 'border-hairline bg-surface text-ink-secondary hover:bg-raised/60'
            }`}
          >
            No current injuries
          </button>
          <button
            type="button"
            aria-pressed={screening.hasCurrentInjury === true}
            onClick={() => setScreening({ hasCurrentInjury: true })}
            className={`rounded-xl border px-4 py-3 text-left text-sm font-medium transition-colors duration-150 ${
              screening.hasCurrentInjury === true
                ? 'border-accent bg-accent-tint text-ink'
                : 'border-hairline bg-surface text-ink-secondary hover:bg-raised/60'
            }`}
          >
            Yes, I have pain or an injury
          </button>
        </div>
      </fieldset>

      {screening.hasCurrentInjury === true && (
        <div className="space-y-4 rounded-xl border border-hairline bg-canvas p-4">
          <fieldset>
            <legend className="af-label">Which area(s) are affected?</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {INJURY_AREA_OPTIONS.map((option) => {
                const selected = screening.areas.includes(option.value);
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleArea(option.value)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors duration-150 ${
                      selected
                        ? 'border-accent bg-accent-tint text-accent-ink'
                        : 'border-hairline-strong bg-surface text-ink-secondary hover:bg-raised'
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <label className="flex cursor-pointer items-start gap-2.5 text-sm text-ink">
            <input
              type="checkbox"
              checked={screening.redFlagSymptoms}
              onChange={(e) => setScreening({ redFlagSymptoms: e.target.checked })}
              className="mt-0.5 h-4 w-4 rounded border-hairline-strong text-accent focus:ring-accent/40"
            />
            <span>
              I experience chest pain, dizziness, fainting, numbness, or sharp pain at rest.
            </span>
          </label>

          {screening.redFlagSymptoms && (
            <div role="alert" className="af-alert-error text-xs">
              Stop and consult a qualified doctor or physiotherapist before starting an exercise
              program. AdaptiveFit does not provide medical advice or rehabilitation plans.
            </div>
          )}

          <div>
            <label htmlFor="injury-notes" className="af-label">
              Brief note (optional — avoid names, emails, or phone numbers)
            </label>
            <textarea
              id="injury-notes"
              value={screening.notes}
              onChange={(e) => setScreening({ notes: e.target.value })}
              maxLength={500}
              rows={2}
              placeholder="e.g. mild knee soreness on deep squats"
              className="af-input"
            />
          </div>
        </div>
      )}

      <p className="af-hint">
        This screening is for safety awareness only and is not a medical assessment. If you feel
        pain during a movement, stop and consult a qualified professional.
      </p>
    </div>
  );
};

export default StepInjuryScreening;
