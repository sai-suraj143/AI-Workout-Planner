import type { WorkoutDay } from '../../types/workoutDay';
import { formatDay, formatMinutes, pluralise } from './format';

interface WeekOverviewProps {
  days: WorkoutDay[];
}

/** Scannable one-glance summary of the whole week. */
export const WeekOverview = ({ days }: WeekOverviewProps) => (
  <section aria-label="Week overview" className="af-panel">
    <h2 className="text-base font-medium text-ink">Week overview</h2>
    <p className="mt-1 text-sm text-ink-secondary">
      Training days, recovery days, and session focus at a glance
    </p>

    <ol className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
      {days.map((day) => (
        <li
          key={`${day.dayIndex}-${day.dayName}`}
          className={
            day.restDay
              ? 'rounded-xl border border-dashed border-hairline-strong bg-canvas p-3'
              : 'rounded-xl border border-hairline border-l-2 border-l-accent bg-surface p-3'
          }
        >
          <p className="font-mono text-xs font-medium text-ink-muted">
            {formatDay(day.dayName).slice(0, 3)}
          </p>

          {day.restDay ? (
            <p className="mt-2 text-sm text-ink-muted">Rest</p>
          ) : (
            <>
              <p className="mt-2 line-clamp-2 text-sm font-medium text-ink">{day.focus}</p>
              <p className="mt-2 font-mono text-xs text-ink-muted af-num">
                {formatMinutes(day.estimatedDuration)} · {pluralise(day.exercises.length, 'ex')}
              </p>
            </>
          )}
        </li>
      ))}
    </ol>
  </section>
);
