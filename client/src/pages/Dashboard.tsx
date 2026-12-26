import { useNavigate } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useAuth } from '../services/authService';
import { useAnalytics } from '../services/analyticsService';
import {
  adaptationErrorMessage,
  useAdaptationSummary,
  useGenerateAdaptivePlan,
} from '../services/adaptationService';
import { useProfile } from '../services/profileService';
import {
  FitnessGoal,
  ExperienceLevel,
  TrainingLocation,
} from '../types/fitnessProfile';
import { BrandMark, CheckIcon, SpinnerIcon } from '../components/icons';

const titleCase = (value: string) =>
  value
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');

const sentenceCaseEnum = (value: string | undefined, fallback: string): string => {
  if (!value || !value.trim()) return fallback;
  const words = value.split(/[_\s]+/).filter(Boolean);
  if (words.length === 0) return fallback;
  return words
    .map((word, index) =>
      index === 0
        ? word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
        : word.toLowerCase(),
    )
    .join(' ');
};

/** Guards against a missing/unknown enum value instead of crashing the render. */
const safeFormat = (value: string | undefined, fallback = 'Not set'): string =>
  typeof value === 'string' && value.trim() ? titleCase(value) : fallback;

const formatGoal = (goal: FitnessGoal) => safeFormat(goal);
const formatLevel = (level: ExperienceLevel) => safeFormat(level);
const formatLocation = (loc: TrainingLocation) => safeFormat(loc);

const formatDays = (days: string[] | undefined) =>
  Array.isArray(days) && days.length > 0
    ? days.map((day) => safeFormat(day).slice(0, 3)).join(', ')
    : 'Not set';

const formatDuration = (minutes: number | undefined) =>
  typeof minutes === 'number' && minutes > 0 ? `${minutes} min` : 'Not set';

const formatEquipment = (equipment: string[] | undefined) =>
  Array.isArray(equipment) && equipment.length > 0
    ? equipment.map((item) => safeFormat(item)).join(', ')
    : 'None';

const CenteredState = ({ children }: { children: ReactNode }) => (
  <div className="flex min-h-[60vh] items-center justify-center px-4 py-16 text-center">
    <div className="af-card max-w-md p-8">
      <BrandMark className="mx-auto mb-5 h-8 w-8" />
      {children}
    </div>
  </div>
);

const Dashboard = () => {
  const { user, isLoading: authLoading } = useAuth();
  const { profile, isLoading: profileLoading } = useProfile();
  const { data: analyticsSnapshot, isLoading: analyticsLoading } = useAnalytics('7d');
  const {
    data: adaptationSummary,
    isLoading: adaptationLoading,
    error: adaptationError,
    refetch: refetchAdaptationSummary,
  } = useAdaptationSummary();
  const adaptiveGeneration = useGenerateAdaptivePlan();
  const navigate = useNavigate();

  if (authLoading || profileLoading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center text-ink-secondary">
        <SpinnerIcon className="mr-2 h-4 w-4 text-ink-muted" />
        <span className="text-sm">Loading dashboard</span>
      </div>
    );
  }

  if (!user) {
    return (
      <CenteredState>
        <h2 className="text-xl font-medium tracking-tight text-ink">Please log in</h2>
        <p className="mt-2 text-sm text-ink-secondary">
          You need an account to view your dashboard.
        </p>
      </CenteredState>
    );
  }

  if (!profile) {
    return (
      <CenteredState>
        <span className="af-meta mb-4">Step 1 of 2</span>
        <h2 className="text-xl font-medium tracking-tight text-ink">
          Complete your training profile
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
          Share your goals, experience, and schedule so the planner can build the right weekly
          sessions.
        </p>
        <button onClick={() => navigate('/onboarding')} className="af-btn-primary mt-6 w-full">
          Set up profile
        </button>
      </CenteredState>
    );
  }

  const profileFacts: Array<{ label: string; value: string }> = [
    { label: 'Goal', value: formatGoal(profile.goal) },
    { label: 'Experience', value: formatLevel(profile.experienceLevel) },
    { label: 'Location', value: formatLocation(profile.trainingLocation) },
    { label: 'Training days', value: formatDays(profile.availableDays) },
    { label: 'Session length', value: formatDuration(profile.sessionDuration) },
    { label: 'Equipment', value: formatEquipment(profile.equipment) },
  ];

  const handleAdaptiveGenerate = async () => {
    try {
      const result = await adaptiveGeneration.mutateAsync();
      navigate(`/planner/${result.plan._id}`);
    } catch {
      // Error is surfaced in the UI state.
    }
  };

  return (
    <div className="af-enter space-y-6">
      {/* Page heading */}
      <header className="flex flex-col gap-4 border-b border-hairline pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-accent-ink">Overview</p>
          <h1 className="mt-1 text-3xl font-medium tracking-tight text-ink">
            Training dashboard
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-ink-secondary">
            Current profile settings, 7-day completion metrics, and next-week adaptation status.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/onboarding')}
            className="af-btn-secondary"
          >
            Edit profile
          </button>
          <button
            type="button"
            onClick={() => navigate('/planner')}
            className="af-btn-primary"
          >
            Open planner
          </button>
        </div>
      </header>

      {/* 7-day summary metrics */}
      <section aria-label="7-day progress snapshot">
        <div className="mb-3 flex items-center justify-between gap-4">
          <h2 className="text-base font-medium text-ink">Last 7 days</h2>
          <button
            type="button"
            onClick={() => navigate('/analytics')}
            className="af-link text-sm"
          >
            View analytics
          </button>
        </div>

        {analyticsLoading ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="af-card h-24 bg-raised/40" />
            ))}
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="af-card">
              <p className="text-xs text-ink-secondary">Completed workouts</p>
              <p className="mt-2 text-3xl font-medium tracking-tight text-ink af-num">
                {analyticsSnapshot?.completedWorkouts ?? 0}
              </p>
              <p className="mt-1 font-mono text-xs text-ink-muted af-num">
                {analyticsSnapshot?.totalWorkouts ?? 0} logged in 7d
              </p>
            </div>
            <div className="af-card">
              <p className="text-xs text-ink-secondary">Completion rate</p>
              <p className="mt-2 text-3xl font-medium tracking-tight text-ink af-num">
                {Math.round(analyticsSnapshot?.completionRate ?? 0)}%
              </p>
              <p className="mt-1 font-mono text-xs text-ink-muted af-num">
                vs planned sessions
              </p>
            </div>
            <div className="af-card">
              <p className="text-xs text-ink-secondary">Current streak</p>
              <p className="mt-2 text-3xl font-medium tracking-tight text-ink af-num">
                {analyticsSnapshot?.streaks?.currentStreak ?? 0}d
              </p>
              <p className="mt-1 font-mono text-xs text-ink-muted af-num">
                Best {analyticsSnapshot?.streaks?.longestStreak ?? 0}d
                {(analyticsSnapshot?.plateauFlags?.length ?? 0) > 0
                  ? ` · ${analyticsSnapshot?.plateauFlags?.length} plateau`
                  : ''}
              </p>
            </div>
            <div className="af-card">
              <p className="text-xs text-ink-secondary">Recent sessions</p>
              <p className="mt-2 text-3xl font-medium tracking-tight text-ink af-num">
                {analyticsSnapshot?.recentActivity.length ?? 0}
              </p>
              <p className="mt-1 font-mono text-xs text-ink-muted af-num">
                7d activity entries
              </p>
            </div>
          </div>
        )}
      </section>

      {/* Adaptive training insights */}
      <section className="af-panel" aria-label="Adaptive training insights">
        <div className="flex flex-col gap-4 border-b border-hairline pb-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2.5">
              <h2 className="text-lg font-medium text-ink">Adaptive next week</h2>
              <span className="af-status-accent">
                {sentenceCaseEnum(adaptationSummary?.decision, 'Baseline')}
              </span>
            </div>
            <p className="mt-1 text-sm text-ink-secondary">
              Adjusts volume and intensity based on your recent adherence and session completion
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleAdaptiveGenerate()}
            disabled={adaptiveGeneration.isPending}
            className="af-btn-primary shrink-0"
          >
            {adaptiveGeneration.isPending ? (
              <>
                <SpinnerIcon />
                Generating…
              </>
            ) : (
              'Generate adaptive plan'
            )}
          </button>
        </div>

        {adaptationLoading ? (
          <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="af-well h-20" />
            ))}
          </div>
        ) : adaptationError ? (
          <div className="mt-5 flex flex-col gap-3 rounded-xl border border-negative/20 bg-negative-tint p-4 text-sm text-negative sm:flex-row sm:items-center sm:justify-between">
            <p>{adaptationErrorMessage(adaptationError, 'Could not load adaptive insights.')}</p>
            <button
              type="button"
              onClick={() => void refetchAdaptationSummary()}
              disabled={adaptationLoading}
              className="af-btn-secondary shrink-0"
            >
              Retry
            </button>
          </div>
        ) : (
          <div className="mt-5 grid gap-6 lg:grid-cols-[1fr_1.1fr]">
            <dl className="grid grid-cols-2 gap-3">
              <div className="af-well">
                <dt className="text-xs text-ink-secondary">Adherence</dt>
                <dd className="mt-1.5 text-base font-medium text-ink">
                  {sentenceCaseEnum(adaptationSummary?.adherence, 'Insufficient data')}
                </dd>
              </div>
              <div className="af-well">
                <dt className="text-xs text-ink-secondary">Completion rate</dt>
                <dd className="mt-1.5 font-mono text-base font-medium text-ink af-num">
                  {Math.round(adaptationSummary?.summary?.completionRate ?? 0)}%
                </dd>
              </div>
              <div className="af-well">
                <dt className="text-xs text-ink-secondary">Trend</dt>
                <dd className="mt-1.5 text-base font-medium text-ink">
                  {sentenceCaseEnum(adaptationSummary?.trend, 'Not enough history')}
                </dd>
              </div>
              <div className="af-well">
                <dt className="text-xs text-ink-secondary">Recent workouts</dt>
                <dd className="mt-1.5 font-mono text-base font-medium text-ink af-num">
                  {adaptationSummary?.summary?.recentWorkoutCount ?? 0}
                </dd>
              </div>
            </dl>

            <div className="af-well">
              <h3 className="text-sm font-medium text-ink">Reasoning</h3>
              {(adaptationSummary?.reasons ?? []).length > 0 ? (
                <ul className="mt-3 space-y-2 text-sm text-ink-secondary">
                  {(adaptationSummary?.reasons ?? []).map((reason) => (
                    <li key={reason} className="flex items-start gap-2">
                      <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-accent-ink" />
                      <span>{reason}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-ink-muted">
                  Complete a few sessions to unlock personalized progression notes.
                </p>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Compact training profile summary */}
      <section className="af-panel" aria-label="Training profile summary">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline pb-4">
          <div>
            <h2 className="text-base font-medium text-ink">Training profile</h2>
            <p className="mt-0.5 text-sm text-ink-secondary">
              Defaults used when building a new weekly plan
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/onboarding')}
            className="af-btn-secondary"
          >
            Update answers
          </button>
        </div>

        <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-6">
          {profileFacts.map((fact) => (
            <div key={fact.label}>
              <dt className="text-xs text-ink-muted">{fact.label}</dt>
              <dd className="mt-1 text-sm font-medium text-ink">{fact.value}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
};

export default Dashboard;
