interface OnboardingProgressProps {
  currentStep: number;
  totalSteps: number;
  stepLabel: string;
}

const OnboardingProgress = ({
  currentStep,
  totalSteps,
  stepLabel,
}: OnboardingProgressProps) => {
  const safeTotal = Math.max(totalSteps, 1);
  const safeCurrent = Math.min(Math.max(currentStep, 1), safeTotal);
  const percentage = Math.round((safeCurrent / safeTotal) * 100);

  return (
    <div className="space-y-3 border-b border-hairline pb-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="text-sm font-medium text-ink">
          <span className="font-mono text-xs text-ink-muted af-num">
            Step {safeCurrent} of {safeTotal}
          </span>
          <span className="ml-2 text-ink">{stepLabel}</span>
        </p>
        <p className="font-mono text-xs text-ink-muted af-num">{percentage}%</p>
      </div>

      <div
        role="progressbar"
        aria-valuemin={1}
        aria-valuemax={safeTotal}
        aria-valuenow={safeCurrent}
        aria-valuetext={`Step ${safeCurrent} of ${safeTotal}, ${stepLabel}`}
        className="h-1.5 w-full overflow-hidden rounded-full bg-raised"
      >
        <div
          className="h-full rounded-full bg-accent transition-[width] duration-300 ease-out"
          style={{ width: `${percentage}%` }}
        />
      </div>
    </div>
  );
};

export default OnboardingProgress;
