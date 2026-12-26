import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BrandMark } from '../components/icons';
import { analyticsErrorMessage, useAnalytics } from '../services/analyticsService';
import type { AnalyticsRange, AnalyticsSummary, RecentActivityEntry } from '../types/analytics';

const RANGE_OPTIONS: AnalyticsRange[] = ['7d', '30d', '90d'];

const EMPTY_ANALYTICS: AnalyticsSummary = {
  totalWorkouts: 0,
  completedWorkouts: 0,
  abandonedWorkouts: 0,
  inProgressWorkouts: 0,
  completionRate: 0,
  totalPlannedMinutes: 0,
  totalActualMinutes: 0,
  averageActualMinutes: 0,
  frequency: [],
  plannedVsActual: [],
  completion: { completed: 0, abandoned: 0 },
  exercisePerformance: [],
  strengthTrends: [],
  weeklySetsPerMuscle: [],
  plateauFlags: [],
  recentActivity: [],
  streaks: { currentStreak: 0, longestStreak: 0 },
};

const RANGE_LABELS: Record<AnalyticsRange, string> = {
  '7d': '7 days',
  '30d': '30 days',
  '90d': '90 days',
};

const formatMinutes = (minutes: number | undefined): string => {
  const value = typeof minutes === 'number' && Number.isFinite(minutes) ? Math.max(0, minutes) : 0;
  return `${Math.round(value)} min`;
};

const formatPercent = (value: number | undefined): string => {
  const safeValue = typeof value === 'number' && Number.isFinite(value) ? value : 0;
  return `${Math.round(safeValue)}%`;
};

const formatShortDate = (value: string | Date | undefined): string => {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return String(value);
  return parsed.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

const formatLongDate = (value: string | Date | undefined): string => {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return String(value);
  return parsed.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
};

const StatusChip = ({ status }: { status: string }) => {
  if (status === 'completed') return <span className="af-status-positive">Completed</span>;
  if (status === 'abandoned') return <span className="af-status-caution">Abandoned</span>;
  if (status === 'in_progress') return <span className="af-status-accent">In progress</span>;
  return <span className="af-status-neutral">Workout</span>;
};

const SummaryCard = ({
  label,
  value,
  helper,
}: {
  label: string;
  value: string;
  helper?: string;
}) => (
  <div className="af-card">
    <p className="text-xs text-ink-secondary">{label}</p>
    <p className="mt-2 text-3xl font-medium tracking-tight text-ink af-num">{value}</p>
    {helper ? <p className="mt-1 font-mono text-xs text-ink-muted af-num">{helper}</p> : null}
  </div>
);

const Analytics: React.FC = () => {
  const navigate = useNavigate();
  const [range, setRange] = useState<AnalyticsRange>('7d');
  const { data: analytics, isLoading, error, refetch } = useAnalytics(range);

  const data = analytics ?? EMPTY_ANALYTICS;
  const hasCompletedWorkouts = (data.completedWorkouts ?? 0) > 0;

  const frequencyData = useMemo(
    () =>
      Array.isArray(data.frequency)
        ? data.frequency.map((entry) => ({
            ...entry,
            label: formatShortDate(entry.date),
          }))
        : [],
    [data.frequency],
  );

  const plannedVsActualData = useMemo(
    () =>
      Array.isArray(data.plannedVsActual)
        ? data.plannedVsActual.map((entry) => ({
            ...entry,
            label: formatShortDate(entry.date),
          }))
        : [],
    [data.plannedVsActual],
  );

  const completedCount = Number(data.completion?.completed ?? 0);
  const abandonedCount = Number(data.completion?.abandoned ?? 0);
  const completionTotal = completedCount + abandonedCount;
  const completedShare =
    completionTotal > 0 ? Math.round((completedCount / completionTotal) * 100) : 0;

  const summaryCards = [
    {
      label: 'Completed workouts',
      value: String(data.completedWorkouts ?? 0),
      helper: `${data.totalWorkouts ?? 0} total logged`,
    },
    {
      label: 'Completion rate',
      value: formatPercent(data.completionRate),
      helper: `${completedCount} completed · ${abandonedCount} abandoned`,
    },
    {
      label: 'Total workout time',
      value: formatMinutes(data.totalActualMinutes),
      helper: `Planned ${formatMinutes(data.totalPlannedMinutes)}`,
    },
    {
      label: 'Current streak',
      value: `${data.streaks?.currentStreak ?? 0} days`,
      helper: `Longest ${data.streaks?.longestStreak ?? 0} days`,
    },
  ];

  if (isLoading) {
    return (
      <div className="space-y-6">
        <header className="border-b border-hairline pb-6">
          <p className="text-sm font-medium text-accent-ink">Analytics</p>
          <h1 className="mt-1 text-3xl font-medium tracking-tight text-ink">Training progress</h1>
        </header>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="af-card h-24 bg-raised/40" />
          ))}
        </div>
        <div className="grid gap-6 lg:grid-cols-[1.7fr_1fr]">
          <div className="af-panel h-80 bg-raised/40" />
          <div className="af-panel h-80 bg-raised/40" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto w-full max-w-xl py-12">
        <div className="af-card p-8 text-center">
          <BrandMark className="mx-auto mb-5 h-8 w-8" />
          <h1 className="text-xl font-medium tracking-tight text-ink">
            Unable to load analytics right now
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
            {analyticsErrorMessage(error, 'Something went wrong while loading your progress data.')}
          </p>
          <button
            type="button"
            onClick={() => void refetch()}
            className="af-btn-primary mt-6"
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="af-enter space-y-6 overflow-x-hidden">
      <header className="flex flex-col gap-4 border-b border-hairline pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-accent-ink">Analytics</p>
          <h1 className="mt-1 text-3xl font-medium tracking-tight text-ink">Training progress</h1>
          <p className="mt-2 max-w-2xl text-sm text-ink-secondary">
            Track consistency and compare planned durations with completed sessions.
          </p>
        </div>

        <div
          className="inline-flex shrink-0 rounded-lg border border-hairline bg-raised/60 p-1"
          aria-label="Date range selector"
        >
          {RANGE_OPTIONS.map((option) => {
            const selected = option === range;
            return (
              <button
                key={option}
                type="button"
                onClick={() => setRange(option)}
                aria-pressed={selected}
                className={`h-8 rounded-md px-3 text-xs font-medium transition-colors duration-150 ${
                  selected
                    ? 'bg-surface text-ink shadow-[0_1px_2px_rgba(28,25,23,0.06)]'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                {RANGE_LABELS[option]}
              </button>
            );
          })}
        </div>
      </header>

      <section
        className="grid gap-4 md:grid-cols-2 xl:grid-cols-4"
        aria-label="Analytics summary cards"
      >
        {summaryCards.map((card) => (
          <SummaryCard
            key={card.label}
            label={card.label}
            value={card.value}
            helper={card.helper}
          />
        ))}
      </section>

      {!hasCompletedWorkouts ? (
        <section className="af-panel">
          <h2 className="text-lg font-medium text-ink">No completed workouts in this period</h2>
          <p className="mt-1.5 max-w-2xl text-sm text-ink-secondary">
            Completing workouts populates your duration trends, frequency breakdown, and exercise
            logs.
          </p>
        </section>
      ) : (
        <>
          {/* Hero chart (2/3) + completion & streak breakdown (1/3) */}
          <section className="grid gap-6 lg:grid-cols-[1.8fr_1fr]">
            <div className="af-panel">
              <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <h2 className="text-base font-medium text-ink">Planned vs actual duration</h2>
                  <p className="mt-0.5 text-sm text-ink-secondary">
                    Completed session minutes compared to target
                  </p>
                </div>
                <div className="flex items-center gap-4 text-xs text-ink-secondary">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-[#a8a29e]" aria-hidden="true" />
                    Planned
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-accent" aria-hidden="true" />
                    Actual
                  </span>
                </div>
              </div>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={plannedVsActualData}
                    margin={{ top: 12, right: 12, left: -12, bottom: 0 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="rgba(28, 25, 23, 0.08)"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="label"
                      stroke="#78716c"
                      tick={{ fontSize: 11, fontFamily: 'IBM Plex Mono, monospace' }}
                      tickLine={false}
                      axisLine={false}
                      minTickGap={24}
                    />
                    <YAxis
                      stroke="#78716c"
                      tick={{ fontSize: 11, fontFamily: 'IBM Plex Mono, monospace' }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#fdfcfa',
                        borderColor: 'rgba(28, 25, 23, 0.12)',
                        borderRadius: '10px',
                        fontSize: '12px',
                      }}
                      formatter={(value, name) => [
                        `${Number(value ?? 0)} min`,
                        name === 'plannedMinutes' ? 'Planned' : 'Actual',
                      ]}
                    />
                    <Line
                      type="monotone"
                      dataKey="plannedMinutes"
                      name="Planned"
                      stroke="#a8a29e"
                      strokeWidth={2}
                      strokeDasharray="4 4"
                      dot={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="actualMinutes"
                      name="Actual"
                      stroke="#c2410c"
                      strokeWidth={2.5}
                      dot={{ r: 3, fill: '#c2410c' }}
                      activeDot={{ r: 5 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="af-panel flex flex-col justify-between">
              <div>
                <h2 className="text-base font-medium text-ink">Completion breakdown</h2>
                <p className="mt-0.5 text-sm text-ink-secondary">
                  Completed versus abandoned sessions
                </p>

                <div className="mt-6">
                  <div className="flex items-baseline justify-between">
                    <span className="font-mono text-2xl font-medium text-ink af-num">
                      {completedShare}%
                    </span>
                    <span className="font-mono text-xs text-ink-muted af-num">
                      {completedCount} of {completionTotal} sessions
                    </span>
                  </div>
                  <div className="mt-3 flex h-2.5 w-full overflow-hidden rounded-full bg-raised">
                    <div
                      className="bg-accent transition-[width] duration-300"
                      style={{ width: `${completedShare}%` }}
                    />
                  </div>
                  <div className="mt-3 flex items-center justify-between text-xs text-ink-secondary">
                    <span>Completed: {completedCount}</span>
                    <span>Abandoned: {abandonedCount}</span>
                  </div>
                </div>
              </div>

              <div className="mt-6 grid grid-cols-2 gap-3 border-t border-hairline pt-5">
                <div className="af-well">
                  <p className="text-xs text-ink-secondary">Average session</p>
                  <p className="mt-1 font-mono text-lg font-medium text-ink af-num">
                    {formatMinutes(data.averageActualMinutes)}
                  </p>
                </div>
                <div className="af-well">
                  <p className="text-xs text-ink-secondary">Longest streak</p>
                  <p className="mt-1 font-mono text-lg font-medium text-ink af-num">
                    {data.streaks?.longestStreak ?? 0}d
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* Secondary row: Frequency + Exercise performance table */}
          <section className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
            <div className="af-panel">
              <div className="mb-4">
                <h2 className="text-base font-medium text-ink">Workout frequency</h2>
                <p className="mt-0.5 text-sm text-ink-secondary">
                  Sessions logged across the selected period
                </p>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={frequencyData}
                    margin={{ top: 12, right: 8, left: -16, bottom: 0 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="rgba(28, 25, 23, 0.08)"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="label"
                      stroke="#78716c"
                      tick={{ fontSize: 11, fontFamily: 'IBM Plex Mono, monospace' }}
                      tickLine={false}
                      axisLine={false}
                      minTickGap={24}
                    />
                    <YAxis
                      allowDecimals={false}
                      stroke="#78716c"
                      tick={{ fontSize: 11, fontFamily: 'IBM Plex Mono, monospace' }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#fdfcfa',
                        borderColor: 'rgba(28, 25, 23, 0.12)',
                        borderRadius: '10px',
                        fontSize: '12px',
                      }}
                      formatter={(value) => [`${Number(value ?? 0)} workouts`, 'Sessions']}
                    />
                    <Bar dataKey="count" radius={[6, 6, 0, 0]} fill="#c2410c" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="af-panel">
              <div className="mb-4">
                <h2 className="text-base font-medium text-ink">Exercise performance</h2>
                <p className="mt-0.5 text-sm text-ink-secondary">
                  Recent completed exercise volume
                </p>
              </div>

              {Array.isArray(data.exercisePerformance) && data.exercisePerformance.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="min-w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-hairline text-xs text-ink-muted">
                        <th className="pb-2.5 pr-4 font-medium">Exercise</th>
                        <th className="pb-2.5 pr-4 font-medium">Planned</th>
                        <th className="pb-2.5 pr-4 font-medium">Actual</th>
                        <th className="pb-2.5 font-medium text-right">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-hairline">
                      {data.exercisePerformance.slice(0, 8).map((exercise, index) => (
                        <tr key={`${exercise.exerciseName}-${exercise.date ?? index}`}>
                          <td className="py-2.5 pr-4 font-medium text-ink">
                            {exercise.exerciseName}
                          </td>
                          <td className="py-2.5 pr-4 font-mono text-xs text-ink-secondary af-num">
                            {exercise.plannedSets} × {exercise.plannedReps}
                          </td>
                          <td className="py-2.5 pr-4 font-mono text-xs text-ink af-num">
                            {exercise.actualSets} × {exercise.actualReps}
                          </td>
                          <td className="py-2.5 text-right font-mono text-xs text-ink-muted af-num">
                            {formatShortDate(exercise.date)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-sm text-ink-muted">No exercise performance data yet.</p>
              )}
            </div>
          </section>

          {/* Estimated strength trends & weekly sets per muscle */}
          <section className="grid gap-6 lg:grid-cols-2">
            <div className="af-panel">
              <div className="mb-4">
                <h2 className="text-base font-medium text-ink">Estimated strength trend</h2>
                <p className="mt-0.5 text-sm text-ink-secondary">
                  Epley 1RM estimate from completed sets of 1–10 reps (for trends only)
                </p>
              </div>

              {Array.isArray(data.plateauFlags) && data.plateauFlags.length > 0 && (
                <div className="mb-4 space-y-2 rounded-xl border border-caution/25 bg-caution-tint/60 p-3 text-xs text-ink">
                  <p className="font-medium text-caution">Plateau flags</p>
                  <ul className="space-y-1">
                    {data.plateauFlags.map((flag) => (
                      <li key={flag.groupKey}>
                        <span className="font-medium">{flag.exerciseName}:</span> {flag.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {Array.isArray(data.strengthTrends) && data.strengthTrends.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="min-w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-hairline text-xs text-ink-muted">
                        <th className="pb-2.5 pr-4 font-medium">Exercise</th>
                        <th className="pb-2.5 pr-4 font-medium">Est. 1RM</th>
                        <th className="pb-2.5 pr-4 font-medium">Sessions</th>
                        <th className="pb-2.5 font-medium text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-hairline">
                      {data.strengthTrends.slice(0, 8).map((trend) => (
                        <tr key={trend.groupKey}>
                          <td className="py-2.5 pr-4 font-medium text-ink">
                            {trend.exerciseName}
                          </td>
                          <td className="py-2.5 pr-4 font-mono text-xs text-ink af-num">
                            {trend.latestOneRepMaxKg} kg
                          </td>
                          <td className="py-2.5 pr-4 font-mono text-xs text-ink-secondary af-num">
                            {trend.points.length}
                          </td>
                          <td className="py-2.5 text-right">
                            {trend.plateau.isPlateau ? (
                              <span className="af-status-caution">Plateau</span>
                            ) : trend.plateau.weeklyGainPercent !== null ? (
                              <span className="af-status-positive af-num">
                                +{trend.plateau.weeklyGainPercent}%/wk
                              </span>
                            ) : (
                              <span className="af-status-neutral">Tracking</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-sm text-ink-muted">
                  Log weighted sets of 1–10 reps to see estimated strength trends.
                </p>
              )}
            </div>

            <div className="af-panel">
              <div className="mb-4">
                <h2 className="text-base font-medium text-ink">Weekly sets per muscle</h2>
                <p className="mt-0.5 text-sm text-ink-secondary">
                  Completed working sets grouped by week and primary muscle
                </p>
              </div>

              {Array.isArray(data.weeklySetsPerMuscle) && data.weeklySetsPerMuscle.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="min-w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-hairline text-xs text-ink-muted">
                        <th className="pb-2.5 pr-4 font-medium">Week of</th>
                        <th className="pb-2.5 pr-4 font-medium">Muscle</th>
                        <th className="pb-2.5 font-medium text-right">Sets</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-hairline">
                      {data.weeklySetsPerMuscle.slice(-12).map((row) => (
                        <tr key={`${row.weekStart}-${row.muscle}`}>
                          <td className="py-2.5 pr-4 font-mono text-xs text-ink-muted af-num">
                            {formatShortDate(row.weekStart)}
                          </td>
                          <td className="py-2.5 pr-4 capitalize text-ink">
                            {row.muscle}
                          </td>
                          <td className="py-2.5 text-right font-mono text-xs font-medium text-ink af-num">
                            {row.sets}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-sm text-ink-muted">
                  No muscle volume recorded for exercises in the catalog during this period.
                </p>
              )}
            </div>
          </section>

          {/* Recent activity */}
          <section className="af-panel">
            <div className="mb-4 flex items-baseline justify-between gap-2">
              <div>
                <h2 className="text-base font-medium text-ink">Recent activity</h2>
                <p className="mt-0.5 text-sm text-ink-secondary">Latest logged sessions</p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/history')}
                className="af-link text-sm"
              >
                All history
              </button>
            </div>

            {Array.isArray(data.recentActivity) && data.recentActivity.length > 0 ? (
              <ul className="divide-y divide-hairline">
                {data.recentActivity.map((workout: RecentActivityEntry) => (
                  <li key={workout._id}>
                    <button
                      type="button"
                      onClick={() =>
                        navigate('/history', { state: { openWorkoutId: workout._id } })
                      }
                      className="flex w-full items-center justify-between gap-4 rounded-xl px-2 py-3 text-left transition-colors duration-150 hover:bg-raised/50"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium text-ink">{workout.dayName}</span>
                          <StatusChip status={workout.status} />
                        </div>
                        <p className="mt-1 truncate text-sm text-ink-secondary">{workout.focus}</p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="font-mono text-sm font-medium text-ink af-num">
                          {formatMinutes(workout.actualDuration ?? 0)}
                        </p>
                        <p className="mt-0.5 font-mono text-xs text-ink-muted af-num">
                          {formatLongDate(workout.workoutDate)} · planned{' '}
                          {formatMinutes(workout.plannedDuration)}
                        </p>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-ink-muted">No recent activity to show.</p>
            )}
          </section>
        </>
      )}
    </div>
  );
};

export default Analytics;
