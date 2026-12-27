import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../services/authService';
import {
  AnalyticsIcon,
  BrandMark,
  CalendarIcon,
  DashboardIcon,
  HistoryIcon,
  LogOutIcon,
  MenuIcon,
  SlidersIcon,
  SpinnerIcon,
  XIcon,
} from './icons';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: DashboardIcon, matchPrefixes: ['/dashboard'] },
  { to: '/planner', label: 'Planner', icon: CalendarIcon, matchPrefixes: ['/planner', '/workout'] },
  { to: '/analytics', label: 'Analytics', icon: AnalyticsIcon, matchPrefixes: ['/analytics'] },
  { to: '/history', label: 'History', icon: HistoryIcon, matchPrefixes: ['/history'] },
  { to: '/onboarding', label: 'Training profile', icon: SlidersIcon, matchPrefixes: ['/onboarding'] },
  { to: '/privacy', label: 'Privacy & data', icon: SlidersIcon, matchPrefixes: ['/privacy'] },
];

const AuthLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, isLoading, logout } = useAuth();
  const { pathname } = useLocation();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  const handleLogout = async () => {
    try {
      await logout();
    } catch (err) {
      console.error('Logout failed', err);
    }
  };

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas text-sm text-ink-secondary">
        <SpinnerIcon className="mr-2 h-4 w-4 text-ink-muted" />
        <span>Loading</span>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas text-sm text-ink-secondary">
        Please log in
      </div>
    );
  }

  const initials = user.name ? user.name.trim().charAt(0).toUpperCase() : 'U';

  return (
    <div className="af-app-shell flex-col md:flex-row">
      {/* Mobile top bar */}
      <header className="flex h-14 items-center justify-between border-b border-hairline bg-surface px-4 md:hidden">
        <Link to="/dashboard" className="flex items-center gap-2.5">
          <BrandMark className="h-6 w-6" />
          <span className="text-base font-semibold tracking-tight text-ink">AdaptiveFit</span>
        </Link>
        <button
          type="button"
          onClick={() => setIsSidebarOpen((prev) => !prev)}
          className="af-icon-button"
          aria-label={isSidebarOpen ? 'Close menu' : 'Open menu'}
          aria-expanded={isSidebarOpen}
        >
          {isSidebarOpen ? <XIcon /> : <MenuIcon />}
        </button>
      </header>

      {/* Mobile drawer backdrop */}
      {isSidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-ink/35 md:hidden"
          onClick={() => setIsSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Single sidebar: slide-over drawer on mobile, static rail on desktop */}
      <aside
        className={`${
          isSidebarOpen ? 'translate-x-0' : '-translate-x-full'
        } fixed inset-y-0 left-0 z-40 flex w-64 shrink-0 flex-col border-r border-hairline bg-sidebar
          transition-transform duration-200 ease-out md:sticky md:top-0 md:z-auto md:h-screen md:translate-x-0`}
      >
        <div className="flex h-16 items-center justify-between px-4">
          <Link
            to="/dashboard"
            onClick={() => setIsSidebarOpen(false)}
            className="flex items-center gap-2.5 rounded-lg px-2 py-1 focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:outline-none"
          >
            <BrandMark className="h-6 w-6 shrink-0" />
            <span className="text-base font-semibold tracking-tight text-ink">AdaptiveFit</span>
          </Link>
          <button
            type="button"
            onClick={() => setIsSidebarOpen(false)}
            className="af-icon-button md:hidden"
            aria-label="Close menu"
          >
            <XIcon />
          </button>
        </div>

        <nav aria-label="Primary" className="flex-1 overflow-y-auto px-4 pt-4">
          <p className="mb-2 px-3 text-xs font-medium text-ink-muted">Training</p>
          <ul className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = item.matchPrefixes.some((prefix) => pathname.startsWith(prefix));

              return (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    onClick={() => setIsSidebarOpen(false)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`af-nav-item ${isActive ? 'af-nav-item-active' : ''}`}
                  >
                    <span className="flex w-4 shrink-0 items-center justify-center">
                      <Icon className={isActive ? 'h-4 w-4 text-accent' : 'h-4 w-4 text-ink-muted'} />
                    </span>
                    <span className="truncate">{item.label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="border-t border-hairline p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="af-avatar" aria-hidden="true">
                {initials}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-ink">{user.name ?? 'User'}</p>
                <p className="truncate text-xs text-ink-muted">{user.email}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="af-icon-button shrink-0"
              aria-label="Log out"
              title="Log out"
            >
              <LogOutIcon />
            </button>
          </div>
        </div>
      </aside>

      <main className="min-w-0 flex-1">
        <div className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
          {children}
        </div>
      </main>
    </div>
  );
};

export default AuthLayout;
