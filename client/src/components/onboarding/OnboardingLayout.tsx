import type { ReactNode } from 'react';

interface OnboardingLayoutProps {
  eyebrow: string;
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
}

const OnboardingLayout = ({
  eyebrow,
  title,
  subtitle,
  children,
  footer,
}: OnboardingLayoutProps) => (
  <div className="af-enter mx-auto w-full max-w-3xl pb-8">
    <header className="mb-6">
      <p className="text-sm font-medium text-accent-ink">{eyebrow}</p>
      <h1 className="mt-1 text-2xl font-medium tracking-tight text-ink sm:text-3xl">{title}</h1>
      <p className="mt-2 text-sm text-ink-secondary">{subtitle}</p>
    </header>

    <div className="rounded-2xl border border-hairline bg-surface shadow-[0_1px_2px_rgba(28,25,23,0.04)]">
      <div className="px-6 py-6 sm:px-8">{children}</div>
      {footer ? (
        <div className="rounded-b-2xl border-t border-hairline bg-canvas px-6 py-4 sm:px-8">
          {footer}
        </div>
      ) : null}
    </div>
  </div>
);

export default OnboardingLayout;
