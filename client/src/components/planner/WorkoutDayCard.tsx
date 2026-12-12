import type { WorkoutDay } from '../../types/workoutDay';
import { planErrorMessage, useRegenerateDay } from '../../services/planService';
import { ExerciseCard } from './ExerciseCard';
import { RestDayCard } from './RestDayCard';
import { formatDay, formatMinutes, pluralise } from './format';
import { useNavigate } from 'react-router-dom';

interface WorkoutDayCardProps {
  day: WorkoutDay;
  planId: string;
}

/** One day of the week: either a recovery day or a full training session. */
export const WorkoutDayCard = ({ day, planId }: WorkoutDayCardProps) => {
  const navigate = useNavigate();
  const regenerateMutation = useRegenerateDay();

  if (day.restDay) {
    return <RestDayCard day={day} />;
  }

  const handleViewWorkout = () => {
    navigate(`/workout/${planId}/${day.dayIndex}`);
  };

  const handleRegenerateDay = async () => {
    if (
      !window.confirm(
        `Regenerate ${formatDay(day.dayName)}?\n\nThis will replace the planned exercises for this day. Completed workout history will not be changed.`,
      )
    ) {
      return;
    }

    try {
      await regenerateMutation.mutateAsync({
        planId,
        dayIndex: day.dayIndex,
        reason: 'user_requested_regeneration',
        notes: 'Refresh this day while preserving the rest of the plan.',
      });
    } catch {
      // Error is surfaced inline below.
    }
  };

  return (
    <section
      aria-label={`${formatDay(day.dayName)} workout`}
      className="af-panel border-l-2 border-l-accent"
    >
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-hairline pb-4">
        <div className="min-w-0">
          <h3 className="text-base font-medium text-ink">{formatDay(day.dayName)}</h3>
          <p className="mt-1 text-sm text-ink-secondary">{day.focus}</p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <span className="af-meta af-num">{formatMinutes(day.estimatedDuration)}</span>
          <span className="af-meta af-num">{pluralise(day.exercises.length, 'exercise')}</span>
        </div>
      </header>

      {regenerateMutation.error && (
        <div className="af-alert-error mt-4">
          {planErrorMessage(regenerateMutation.error, 'We could not regenerate this day.')}
        </div>
      )}

      {day.exercises.length > 0 ? (
        <ul className="mt-4 space-y-3">
          {day.exercises.map((exercise, index) => (
            <ExerciseCard
              key={`${exercise.name}-${index}`}
              exercise={exercise}
              planId={planId}
              dayIndex={day.dayIndex}
              exerciseIndex={index}
            />
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-sm text-ink-muted">No exercises listed for this day.</p>
      )}

      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-end">
        <button
          type="button"
          onClick={handleRegenerateDay}
          disabled={regenerateMutation.isPending}
          className="af-btn-secondary"
        >
          {regenerateMutation.isPending ? 'Regenerating…' : 'Regenerate day'}
        </button>
        <button type="button" onClick={handleViewWorkout} className="af-btn-primary">
          Open workout
        </button>
      </div>
    </section>
  );
};
