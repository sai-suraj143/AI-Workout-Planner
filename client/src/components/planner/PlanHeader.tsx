import type { WorkoutPlan } from '../../types/workoutPlan';
import { formatDate, formatGoal, pluralise } from './format';

interface PlanHeaderProps {
  plan: WorkoutPlan;
}

/** Title, summary and the plan's key facts (shown on the detail page). */
export const PlanHeader = ({ plan }: PlanHeaderProps) => {
  const workoutDays = plan.days.filter((day) => !day.restDay).length;
  const generatedAt = plan.aiMetadata?.generatedAt ?? plan.createdAt;

  const facts: Array<{ label: string; value: string; mono?: boolean }> = [
    { label: 'Goal', value: formatGoal(plan.goal) },
    { label: 'Experience', value: formatGoal(plan.experienceLevel) },
    { label: 'Programme', value: `${plan.totalWeeks} week${plan.totalWeeks === 1 ? '' : 's'}`, mono: true },
    { label: 'Current week', value: `Week ${plan.weekNumber}`, mono: true },
    { label: 'Training days', value: pluralise(workoutDays, 'day'), mono: true },
    { label: 'Generated', value: formatDate(generatedAt), mono: true },
  ];

  const isAdaptive = plan.aiMetadata?.generationType === 'adaptive_plan';

  return (
    <header className="af-panel">
      <span className="af-status-accent">{isAdaptive ? 'Adaptive plan' : 'Generated plan'}</span>
      <h1 className="mt-3 text-2xl font-medium tracking-tight text-ink sm:text-3xl">
        {plan.title}
      </h1>
      <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink-secondary">{plan.summary}</p>

      <dl className="mt-6 grid grid-cols-2 gap-4 border-t border-hairline pt-5 sm:grid-cols-3 lg:grid-cols-6">
        {facts.map((fact) => (
          <div key={fact.label}>
            <dt className="text-xs text-ink-muted">{fact.label}</dt>
            <dd className={`mt-1 text-sm font-medium text-ink ${fact.mono ? 'font-mono af-num' : ''}`}>
              {fact.value}
            </dd>
          </div>
        ))}
      </dl>
    </header>
  );
};
