import { useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { TrainingLocation } from '../../types/fitnessProfile';
import type { StepProps } from '../../types/onboarding';
import SelectionCard from './SelectionCard';
import { XIcon } from '../icons';

const LOCATION_OPTIONS: ReadonlyArray<{
  value: TrainingLocation;
  label: string;
  description: string;
}> = [
  { value: 'home', label: 'Home', description: 'Train where you live' },
  { value: 'gym', label: 'Gym', description: 'Train at a gym or club' },
  {
    value: 'both',
    label: 'Home + Gym',
    description: 'Split training between home and gym',
  },
];

const EQUIPMENT_OPTIONS = [
  'No equipment',
  'Dumbbells',
  'Resistance bands',
  'Pull-up bar',
  'Bench',
  'Barbell',
  'Machines',
  'Other',
] as const;

const NO_EQUIPMENT = 'No equipment';

const StepEnvironment = ({ value, onChange }: StepProps) => {
  const [customEquipment, setCustomEquipment] = useState('');

  const isKnown = (item: string): boolean =>
    (EQUIPMENT_OPTIONS as readonly string[]).includes(item);

  const customItems = value.equipment.filter((item) => !isKnown(item));

  const toggleEquipment = (item: string) => {
    const isSelected = value.equipment.includes(item);

    if (item === NO_EQUIPMENT) {
      onChange({ equipment: isSelected ? [] : [NO_EQUIPMENT] });
      return;
    }

    if (isSelected) {
      onChange({ equipment: value.equipment.filter((entry) => entry !== item) });
      return;
    }

    onChange({
      equipment: [...value.equipment.filter((entry) => entry !== NO_EQUIPMENT), item],
    });
  };

  const handleAddCustom = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = customEquipment.trim();
    if (!name) return;

    const alreadyPresent = value.equipment.some(
      (entry) => entry.toLowerCase() === name.toLowerCase(),
    );
    if (!alreadyPresent) {
      onChange({ equipment: [...value.equipment, name] });
    }
    setCustomEquipment('');
  };

  const removeCustom = (item: string) => {
    onChange({ equipment: value.equipment.filter((entry) => entry !== item) });
  };

  return (
    <div className="space-y-6">
      <div>
        <h2
          id="onboarding-location-heading"
          className="text-xl font-medium tracking-tight text-ink"
        >
          Where will you train?
        </h2>
        <p className="mt-1.5 text-sm text-ink-secondary">
          Choose your primary setting so every session fits what you have
        </p>
      </div>

      <section className="space-y-3">
        <div
          role="radiogroup"
          aria-labelledby="onboarding-location-heading"
          className="grid gap-3 sm:grid-cols-3"
        >
          {LOCATION_OPTIONS.map((option) => (
            <SelectionCard
              key={option.value}
              name="onboarding-location"
              value={option.value}
              label={option.label}
              description={option.description}
              checked={value.trainingLocation === option.value}
              onChange={(trainingLocation) => onChange({ trainingLocation })}
            />
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h3 id="onboarding-equipment-heading" className="text-base font-medium text-ink">
          Available equipment
        </h3>
        <p className="text-sm text-ink-secondary">
          Select all that apply. Only exercises matching your setup are scheduled.
        </p>

        <div
          role="group"
          aria-labelledby="onboarding-equipment-heading"
          className="flex flex-wrap gap-2"
        >
          {EQUIPMENT_OPTIONS.map((item) => (
            <SelectionCard
              key={item}
              type="checkbox"
              name="onboarding-equipment"
              variant="chip"
              value={item}
              label={item}
              checked={value.equipment.includes(item)}
              onChange={toggleEquipment}
            />
          ))}
        </div>

        <form
          onSubmit={handleAddCustom}
          className="rounded-xl border border-dashed border-hairline-strong bg-canvas p-4"
        >
          <label htmlFor="custom-equipment" className="af-label">
            Other equipment (optional)
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="custom-equipment"
              type="text"
              value={customEquipment}
              onChange={(event: ChangeEvent<HTMLInputElement>) =>
                setCustomEquipment(event.target.value)
              }
              placeholder="Kettlebell, cable machine"
              maxLength={60}
              className="af-input sm:flex-1"
            />
            <button
              type="submit"
              disabled={customEquipment.trim() === ''}
              className="af-btn-secondary shrink-0"
            >
              Add
            </button>
          </div>

          {customItems.length > 0 ? (
            <ul className="mt-3 flex flex-wrap gap-2">
              {customItems.map((item) => (
                <li key={item}>
                  <button
                    type="button"
                    onClick={() => removeCustom(item)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-accent/30 bg-accent-tint px-2.5 py-1 text-xs font-medium text-accent-ink transition-colors duration-150 hover:bg-accent-tint/70 focus-visible:ring-2 focus-visible:ring-accent/30 focus-visible:outline-none"
                  >
                    <span className="max-w-[14rem] truncate">{item}</span>
                    <XIcon className="h-3.5 w-3.5" />
                    <span className="sr-only">Remove {item}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="af-hint">Add anything else you train with</p>
          )}
        </form>
      </section>
    </div>
  );
};

export default StepEnvironment;
