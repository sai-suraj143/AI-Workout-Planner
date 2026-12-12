import { Link } from 'react-router-dom';
import { BrandMark, CheckIcon } from '../components/icons';

const PREVIEW_DAYS = [
  {
    day: 'Mon',
    title: 'Lower strength',
    meta: '45 min · 5 exercises',
    status: 'Completed',
    state: 'done' as const,
  },
  {
    day: 'Tue',
    title: 'Recovery & mobility',
    meta: 'Rest day',
    status: 'Rest',
    state: 'rest' as const,
  },
  {
    day: 'Wed',
    title: 'Upper push & core',
    meta: '45 min · 4 exercises',
    status: 'Today',
    state: 'active' as const,
  },
  {
    day: 'Fri',
    title: 'Conditioning & pull',
    meta: '40 min · 5 exercises',
    status: 'Planned',
    state: 'planned' as const,
  },
];

const PREVIEW_EXERCISES = [
  { name: 'Barbell bench press', prescription: '4 × 8 reps', rest: '90s rest' },
  { name: 'Incline dumbbell press', prescription: '3 × 10 reps', rest: '75s rest' },
  { name: 'Forearm plank', prescription: '3 × 45s', rest: '45s rest' },
];

const Home = () => (
  <div className="min-h-screen bg-canvas text-ink">
    <header className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8">
      <Link
        to="/"
        className="inline-flex items-center gap-2.5 rounded-lg py-1 focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:outline-none"
      >
        <BrandMark className="h-6 w-6" />
        <span className="text-base font-semibold tracking-tight text-ink">AdaptiveFit</span>
      </Link>
      <nav aria-label="Account" className="flex items-center gap-4">
        <Link
          to="/login"
          className="text-sm font-medium text-ink-secondary transition-colors duration-150 hover:text-ink"
        >
          Log in
        </Link>
        <Link to="/register" className="af-btn-primary h-9 px-4">
          Create account
        </Link>
      </nav>
    </header>

    <main className="mx-auto max-w-6xl px-4 pt-12 pb-20 sm:px-6 lg:px-8 lg:pt-20">
      <div className="af-enter grid items-center gap-12 lg:grid-cols-[1.05fr_0.95fr] lg:gap-16">
        <div>
          <h1 className="text-4xl font-medium tracking-[-0.03em] leading-[1.06] text-ink sm:text-5xl">
            Structured training plans built around your week
          </h1>
          <p className="mt-5 max-w-xl text-base leading-relaxed text-ink-secondary sm:text-lg">
            Choose your training days, equipment, and session length. Log sets and duration live,
            and adjust future weeks from what you actually complete.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link to="/register" className="af-btn-primary h-11 px-5">
              Create account
            </Link>
            <Link to="/login" className="af-btn-secondary h-11 px-5">
              Log in
            </Link>
          </div>
        </div>

        {/* Coded product preview: a real weekly logbook & prescription view */}
        <section
          aria-label="Sample weekly training plan"
          className="rounded-2xl border border-hairline bg-surface p-6 shadow-[0_8px_24px_rgba(28,25,23,0.06)]"
        >
          <div className="flex items-baseline justify-between gap-4 border-b border-hairline pb-4">
            <div>
              <p className="text-sm font-medium text-ink">Strength &amp; Conditioning</p>
              <p className="mt-1 font-mono text-xs text-ink-muted af-num">
                Week 4 · 3 sessions · Home + Dumbbells
              </p>
            </div>
            <span className="af-status-accent">On track</span>
          </div>

          <ul className="mt-4 space-y-2">
            {PREVIEW_DAYS.map((entry) => (
              <li
                key={entry.day}
                className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 ${
                  entry.state === 'active'
                    ? 'border-hairline-strong border-l-2 border-l-accent bg-accent-tint/40'
                    : entry.state === 'rest'
                      ? 'border-dashed border-hairline bg-canvas'
                      : 'border-hairline bg-surface'
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="w-8 shrink-0 font-mono text-xs font-medium text-ink-muted">
                    {entry.day}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-ink">{entry.title}</p>
                    <p className="font-mono text-xs text-ink-muted af-num">{entry.meta}</p>
                  </div>
                </div>
                {entry.state === 'done' ? (
                  <span className="af-status-positive shrink-0">
                    <CheckIcon className="h-3.5 w-3.5" />
                    {entry.status}
                  </span>
                ) : entry.state === 'active' ? (
                  <span className="af-status-accent shrink-0">{entry.status}</span>
                ) : (
                  <span className="af-meta shrink-0">{entry.status}</span>
                )}
              </li>
            ))}
          </ul>

          <div className="mt-4 rounded-xl border border-hairline bg-raised/50 p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-ink-secondary">Wednesday prescription</p>
              <p className="font-mono text-xs text-ink-muted af-num">00:45:00 target</p>
            </div>
            <ul className="mt-3 divide-y divide-hairline">
              {PREVIEW_EXERCISES.map((exercise) => (
                <li key={exercise.name} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                  <span className="text-sm text-ink">{exercise.name}</span>
                  <span className="shrink-0 font-mono text-xs text-ink-secondary af-num">
                    {exercise.prescription} · {exercise.rest}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </div>
    </main>
  </div>
);

export default Home;
