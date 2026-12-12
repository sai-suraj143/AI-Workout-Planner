import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { BrandMark } from './icons';

interface AuthShellProps {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
}

/**
 * Shared frame for Login and Register.
 */
const AuthShell = ({ title, subtitle, children, footer }: AuthShellProps) => (
  <main className="af-auth-bg">
    <div className="af-enter w-full max-w-md">
      <div className="mb-8 flex items-center justify-center">
        <Link
          to="/"
          className="inline-flex items-center gap-2.5 rounded-lg px-2 py-1 focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:outline-none"
        >
          <BrandMark className="h-6 w-6" />
          <span className="text-base font-semibold tracking-tight text-ink">AdaptiveFit</span>
        </Link>
      </div>

      <section className="af-auth-card">
        <header className="mb-6">
          <h1 className="text-2xl font-medium tracking-tight text-ink">{title}</h1>
          <p className="mt-2 text-sm leading-relaxed text-ink-secondary">{subtitle}</p>
        </header>
        {children}
      </section>

      {footer ? <div className="mt-6 text-center text-sm text-ink-secondary">{footer}</div> : null}
    </div>
  </main>
);

export default AuthShell;
