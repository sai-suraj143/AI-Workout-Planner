import type { WorkoutDay } from '../../types/workoutDay';
import { formatDay } from './format';

interface RestDayCardProps {
  day: WorkoutDay;
}

/** Recovery day: deliberately quiet, clearly not a training session. */
export const RestDayCard = ({ day }: RestDayCardProps) => (
  <section
    aria-label={`${formatDay(day.dayName)} is a rest day`}
    className="rounded-2xl border border-dashed border-hairline-strong bg-canvas p-5"
  >
    <div className="flex items-center gap-2.5">
      <span className="af-meta">Rest day</span>
      <h3 className="text-sm font-medium text-ink">{formatDay(day.dayName)}</h3>
    </div>
    <p className="mt-2 text-sm text-ink-secondary">
      {day.focus || 'Recovery and light movement'}
    </p>
    <p className="mt-1 text-xs leading-relaxed text-ink-muted">
      Recovery is when your body adapts. Stretch, take a walk, or rest completely.
    </p>
  </section>
);
