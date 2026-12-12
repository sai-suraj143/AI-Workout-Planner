import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { isAxiosError } from 'axios';
import type { ReactNode } from 'react';
import { useProfile } from '../services/profileService';
import {
  planErrorMessage,
  useDeletePlan,
  useGeneratePlan,
  usePlan,
  usePlans,
} from '../services/planService';
import { PlanHeader } from '../components/planner/PlanHeader';
import { WeekOverview } from '../components/planner/WeekOverview';
import { WorkoutDayCard } from '../components/planner/WorkoutDayCard';
import { GeneratePlanButton } from '../components/planner/GeneratePlanButton';
import { formatDate, formatGoal, pluralise } from '../components/planner/format';
import {
  AlertIcon,
  ArrowLeftIcon,
  BrandMark,
  SpinnerIcon,
} from '../components/icons';

/* ------------------------------------------------------------ shared bits */

const CenteredSpinner = ({ message }: { message: string }) => (
  <div className="flex min-h-[50vh] items-center justify-center text-ink-secondary" role="status">
    <SpinnerIcon className="mr-2 h-4 w-4 text-ink-muted" />
    <span className="text-sm">{message}</span>
  </div>
);

const CenteredState = ({ children }: { children: ReactNode }) => (
  <div className="flex min-h-[50vh] items-center justify-center px-4 py-12 text-center">
    <div className="af-card max-w-md p-8">
      <BrandMark className="mx-auto mb-5 h-8 w-8" />
      {children}
    </div>
  </div>
);

const ErrorAlert = ({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) => (
  <div role="alert" className="af-alert-error">
    <AlertIcon className="mt-0.5 h-4 w-4 shrink-0" />
    <div className="flex-1">{message}</div>
    {onRetry && (
      <button
        type="button"
        onClick={onRetry}
        className="shrink-0 rounded-md px-2 py-1 text-xs font-medium underline underline-offset-4 hover:bg-negative/10 focus-visible:ring-2 focus-visible:ring-negative/30 focus-visible:outline-none"
      >
        Retry
      </button>
    )}
  </div>
);

/* ---------------------------------------------------------- plan history */

const PlanListView = () => {
  const navigate = useNavigate();
  const {
    profile,
    isLoading: profileLoading,
    error: profileError,
    refetch: refetchProfile,
  } = useProfile();
  const {
    data: plans = [],
    isLoading: plansLoading,
    error: plansError,
    refetch: refetchPlans,
  } = usePlans();
  const generateMutation = useGeneratePlan();
  const deleteMutation = useDeletePlan();
  const [isDeleting, setIsDeleting] = useState(false);

  const handleGenerate = async () => {
    try {
      const plan = await generateMutation.mutateAsync();
      navigate(`/planner/${plan._id}`);
    } catch {
      // Surface the failure through generateMutation.error below.
    }
  };

  const handleDelete = async (planId: string) => {
    if (!window.confirm('Delete this workout plan? This cannot be undone.')) return;
    setIsDeleting(true);
    try {
      await deleteMutation.mutateAsync(planId);
    } catch {
      // Surface the failure through deleteMutation.error below.
    } finally {
      setIsDeleting(false);
    }
  };

  if (profileLoading) {
    return <CenteredSpinner message="Loading training profile" />;
  }

  if (profileError) {
    return (
      <div className="mx-auto w-full max-w-2xl py-16">
        <ErrorAlert
          message={planErrorMessage(profileError, 'We could not load your fitness profile.')}
          onRetry={() => void refetchProfile()}
        />
      </div>
    );
  }

  if (!profile) {
    return (
      <CenteredState>
        <span className="af-meta mb-4">Step 1 of 2</span>
        <h1 className="text-xl font-medium tracking-tight text-ink">
          Complete your training profile first
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
          Plans are built from your goals, training days, equipment, and preferences.
        </p>
        <Link to="/onboarding" className="af-btn-primary mt-6 w-full">
          Set up profile
        </Link>
      </CenteredState>
    );
  }

  const generationError = generateMutation.error
    ? planErrorMessage(generateMutation.error, 'We could not generate your plan. Please try again.')
    : null;
  const deletionError = deleteMutation.error
    ? planErrorMessage(deleteMutation.error, 'We could not delete that plan.')
    : null;

  return (
    <div className="af-enter space-y-6">
      <header className="border-b border-hairline pb-6">
        <p className="text-sm font-medium text-accent-ink">Planner</p>
        <h1 className="mt-1 text-3xl font-medium tracking-tight text-ink">Weekly plans</h1>
        <p className="mt-2 max-w-2xl text-sm text-ink-secondary">
          Build a weekly training schedule around your goals, available days, and equipment.
        </p>
      </header>

      <section aria-label="Generate a workout plan" className="af-panel">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="max-w-xl">
            <h2 className="text-lg font-medium text-ink">New weekly plan</h2>
            <p className="mt-1 font-mono text-xs text-ink-secondary af-num">
              {formatGoal(profile.goal)} · {pluralise(profile.availableDays.length, 'training day')}{' '}
              · {profile.sessionDuration} min
            </p>
          </div>
          <GeneratePlanButton
            onGenerate={handleGenerate}
            isGenerating={generateMutation.isPending}
          />
        </div>

        {generateMutation.isPending ? (
          <p role="status" aria-live="polite" className="mt-3 text-sm text-ink-secondary">
            Creating your weekly plan… this can take up to a minute.
          </p>
        ) : null}

        {generationError && (
          <div className="mt-4">
            <ErrorAlert message={generationError} />
          </div>
        )}
      </section>

      <section aria-label="Saved plans">
        <div className="mb-4 flex items-baseline justify-between gap-3">
          <h2 className="text-lg font-medium text-ink">Saved plans</h2>
          {!plansLoading && !plansError && plans.length > 0 && (
            <span className="font-mono text-xs text-ink-muted af-num">
              {pluralise(plans.length, 'plan')}
            </span>
          )}
        </div>

        {deletionError && (
          <div className="mb-4">
            <ErrorAlert message={deletionError} />
          </div>
        )}

        {plansLoading ? (
          <div className="flex min-h-[20vh] items-center justify-center text-ink-secondary" role="status">
            <SpinnerIcon className="mr-2 h-4 w-4 text-ink-muted" />
            <span className="text-sm">Loading plans</span>
          </div>
        ) : plansError ? (
          <ErrorAlert
            message={planErrorMessage(plansError, 'We could not load your plans.')}
            onRetry={() => void refetchPlans()}
          />
        ) : plans.length === 0 ? (
          <div className="af-panel text-center">
            <p className="text-sm font-medium text-ink">No plans yet</p>
            <p className="mt-1 text-sm text-ink-secondary">
              Generate your first weekly plan above to start logging sessions.
            </p>
          </div>
        ) : (
          <ul className="space-y-3">
            {plans.map((plan) => {
              const workoutDays = plan.days.filter((day) => !day.restDay).length;
              return (
                <li key={plan._id} className="af-panel border-l-2 border-l-accent">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <h3 className="text-base font-medium text-ink">
                        <Link to={`/planner/${plan._id}`} className="hover:text-accent-ink hover:underline underline-offset-4">
                          {plan.title}
                        </Link>
                      </h3>
                      <p className="mt-1 line-clamp-2 text-sm text-ink-secondary">{plan.summary}</p>
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <span className="af-meta">{formatGoal(plan.goal)}</span>
                        <span className="af-meta af-num">Week {plan.weekNumber}</span>
                        <span className="af-meta af-num">{pluralise(workoutDays, 'session')}</span>
                        <span className="font-mono text-xs text-ink-muted af-num">
                          {formatDate(plan.createdAt)}
                        </span>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Link to={`/planner/${plan._id}`} className="af-btn-secondary">
                        Open plan
                      </Link>
                      <button
                        type="button"
                        onClick={() => void handleDelete(plan._id)}
                        disabled={isDeleting}
                        className="af-btn-danger"
                      >
                        {isDeleting ? 'Deleting…' : 'Delete'}
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
};

/* ------------------------------------------------------------- plan detail */

const PlanDetailView = ({ planId }: { planId: string }) => {
  const navigate = useNavigate();
  const { data: plan, isLoading, error, refetch } = usePlan(planId);
  const deleteMutation = useDeletePlan();
  const [isDeleting, setIsDeleting] = useState(false);

  const handleDelete = async () => {
    if (!window.confirm('Delete this workout plan? This cannot be undone.')) return;
    setIsDeleting(true);
    try {
      await deleteMutation.mutateAsync(planId);
      navigate('/planner');
    } catch {
      // Surface the failure through deleteMutation.error below.
    } finally {
      setIsDeleting(false);
    }
  };

  if (isLoading) {
    return <CenteredSpinner message="Loading plan" />;
  }

  const notFound = isAxiosError(error) && error.response?.status === 404;

  if (error) {
    return (
      <CenteredState>
        <h1 className="text-xl font-medium tracking-tight text-ink">
          {notFound ? 'Plan not found' : 'Could not load this plan'}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
          {notFound
            ? 'It may have been deleted, or the link is no longer valid.'
            : planErrorMessage(error, 'Something went wrong while loading this plan.')}
        </p>
        <div className="mt-6 flex flex-col justify-center gap-3">
          <Link to="/planner" className="af-btn-primary w-full">
            Back to all plans
          </Link>
          {!notFound && (
            <button type="button" onClick={() => void refetch()} className="af-btn-secondary w-full">
              Try again
            </button>
          )}
        </div>
      </CenteredState>
    );
  }

  if (!plan) {
    return (
      <CenteredState>
        <h1 className="text-xl font-medium tracking-tight text-ink">Plan not found</h1>
        <Link to="/planner" className="af-btn-primary mt-6 w-full">
          Back to all plans
        </Link>
      </CenteredState>
    );
  }

  return (
    <div className="af-enter space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/planner"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-secondary transition-colors duration-150 hover:text-ink"
        >
          <ArrowLeftIcon />
          <span>All plans</span>
        </Link>
        <button
          type="button"
          onClick={() => void handleDelete()}
          disabled={isDeleting}
          className="af-btn-danger"
        >
          {isDeleting ? 'Deleting…' : 'Delete plan'}
        </button>
      </div>

      {deleteMutation.error && (
        <ErrorAlert
          message={planErrorMessage(deleteMutation.error, 'We could not delete that plan.')}
        />
      )}

      <PlanHeader plan={plan} />
      <WeekOverview days={plan.days} />

      <section aria-label="Daily sessions" className="space-y-4">
        <h2 className="text-lg font-medium text-ink">Daily sessions</h2>
        <div className="space-y-4">
          {plan.days.map((day) => (
            <WorkoutDayCard key={`${day.dayIndex}-${day.dayName}`} day={day} planId={plan._id} />
          ))}
        </div>
      </section>
    </div>
  );
};

/* ---------------------------------------------------------------- page */

const Planner = () => {
  const { id } = useParams<{ id: string }>();
  return id ? <PlanDetailView planId={id} /> : <PlanListView />;
};

export default Planner;
