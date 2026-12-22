# Frontend Deep Dive

## 1. Framework & Build System (`VERIFIED`)
- **Stack:** React `19.2.8`, TypeScript `~6.0.2`, Vite `8.3.0` (`@vitejs/plugin-react`), Tailwind CSS v4 (`@tailwindcss/postcss`), `oxlint` (`client/package.json`).
- **Entry Point (`client/src/main.tsx`):** Renders `<StrictMode><App /></StrictMode>` into `#root` and imports `index.css`.
- **HTML Shell (`client/index.html`):** Loads Google Fonts (`Instrument Sans`, `IBM Plex Mono`) and `/favicon.svg`.

## 2. Routing & Layout Architecture (`VERIFIED`: `client/src/App.tsx`)
- **Router:** `BrowserRouter` from `react-router-dom` `^7.18.4`.
- **Public Routes:** `/` (`Home`), `/login` (`Login`), `/register` (`Register`).
- **Protected Routes (wrapped in `<RequireAuth><AuthLayout>...</AuthLayout></RequireAuth>`):**
  - `/dashboard` (`Dashboard`)
  - `/onboarding` (`Onboarding`)
  - `/planner` and `/planner/:id` (`Planner`)
  - `/workout` and `/workout/:planId/:dayIndex` (`Workout`)
  - `/analytics` (`Analytics`)
  - `/history` (`History`)
  - `*` (`404 - Not Found`)
- **Shell (`AuthLayout.tsx`):** Responsive `w-64` desktop sidebar + mobile top bar and slide-over drawer, active route matching (`matchPrefixes`), user initials/email footer, and logout button.

## 3. State Management & API Layer (`VERIFIED`)
- **Server State:** `@tanstack/react-query` (`^5.104.1`) with `QueryClient` instantiated in `App.tsx`. No Redux or React Context providers are used outside `QueryClientProvider` and `BrowserRouter`.
- **Query Keys:**
  - `['user']` (`staleTime: Infinity` in `authService.ts`)
  - `['profile']` (`staleTime: 60_000` in `profileService.ts`, cleared on logout)
  - `['plans', userId]` and `['plan', userId, planId]` (`staleTime: 60_000` in `planService.ts`)
  - `['adaptation', 'summary', userId]` (`staleTime: 60_000` in `adaptationService.ts`)
  - `['analytics', range]` (`staleTime: 60_000` in `analyticsService.ts`)
  - `['activeWorkout', planId, dayIndex]`, `['workout', id]`, `['workoutHistory', limit, offset]` (`workoutLogService.ts`)
- **HTTP Clients:**
  - `client/src/api/client.ts`: Axios instance with `baseURL: import.meta.env.VITE_API_URL` and `withCredentials: true` (throws at startup if `VITE_API_URL` is unset). Used by `authService`, `profileService`, `planService`, `adaptationService`, and `analyticsService`.
  - `client/src/services/workoutLogService.ts`: Uses native `fetch` with `credentials: 'include'` and implements an in-memory per-workout `PUT` serialization queue (`updateQueues`) plus optimistic cache updates (`onMutate` / `onError` rollback) to prevent dropped keystrokes during live logging.
- **Client Draft Persistence:** `onboardingDraftService.ts` stores in-progress wizard answers in `localStorage` under `adaptivedrift.onboarding.draft.<userId>`, validated via `parseStoredForm()` on read and cleared once a server profile loads or saves.

## 4. Form Handling, Validation & Styling (`VERIFIED`)
- **Auth Forms (`Login.tsx`, `Register.tsx`):** Controlled local state + synchronous `validate()` functions mirroring backend rules.
- **Onboarding Wizard (`Onboarding.tsx`, `client/src/validation/onboarding.ts`):** Controlled `OnboardingFormData` state, per-step Zod schemas (`stepSchemas`), full-payload `fitnessProfilePayloadSchema`, and focus management (`panelRef.current?.focus()` on step change).
- **Styling System (`client/src/index.css`):** Tailwind CSS v4 `@theme` tokens defining a warm stone light ramp (`--color-canvas: #f7f5f0`, `--color-surface: #fdfcfa`, `--color-raised: #efeae1`, `--color-sidebar: #f2efe9`), `--color-accent: #c2410c`, `Instrument Sans` / `IBM Plex Mono`, and `.af-*` component classes (`.af-panel`, `.af-card`, `.af-btn-primary`, `.af-input`, `.af-nav-item`, `.af-num`).
- **Performance Observations (`VERIFIED`):** Production Vite bundle (`dist/assets/index-*.js`) is ~924 kB (269 kB gzipped) with no route-level `React.lazy` code splitting yet (noted by Vite chunk warning during build).
