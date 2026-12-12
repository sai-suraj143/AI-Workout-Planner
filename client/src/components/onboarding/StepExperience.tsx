import { ExperienceLevel } from '../../types/fitnessProfile';
import type { StepProps } from '../../types/onboarding';
import SelectionCard from './SelectionCard';

const EXPERIENCE_OPTIONS: ReadonlyArray<{
  value: ExperienceLevel;
  label: string;
  description: string;
}> = [
  {
    value: 'beginner',
    label: 'Beginner',
    description: 'New to structured training, or returning after a break',
  },
  {
    value: 'intermediate',
    label: 'Intermediate',
    description: 'You train most weeks and know the fundamentals',
  },
  {
    value: 'advanced',
    label: 'Advanced',
    description: 'Training consistently long-term and ready for higher volume',
  },
];

const StepExperience = ({ value, onChange }: StepProps) => (
  <div className="space-y-6">
    <div>
      <h2
        id="onboarding-experience-heading"
        className="text-xl font-medium tracking-tight text-ink"
      >
        What&apos;s your experience level?
      </h2>
      <p className="mt-1.5 text-sm text-ink-secondary">
        Sets starting intensity and exercise complexity
      </p>
    </div>

    <div
      role="radiogroup"
      aria-labelledby="onboarding-experience-heading"
      className="grid gap-3 sm:grid-cols-3"
    >
      {EXPERIENCE_OPTIONS.map((option) => (
        <SelectionCard
          key={option.value}
          name="onboarding-experience"
          value={option.value}
          label={option.label}
          description={option.description}
          checked={value.experienceLevel === option.value}
          onChange={(experienceLevel) => onChange({ experienceLevel })}
        />
      ))}
    </div>
  </div>
);

export default StepExperience;
