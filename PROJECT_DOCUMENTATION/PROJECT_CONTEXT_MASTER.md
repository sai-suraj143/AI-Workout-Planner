# Project Context Master (`PROJECT_CONTEXT_MASTER.md`)

> **Purpose:** Self-contained technical context for AI assistants (Antigravity, Claude, ChatGPT) to understand and work on **AdaptiveFit (AI Workout Planner)** without needing to re-read the entire repository. All claims below reflect the **actual verified codebase**.

---

## 1. Project Identity & Purpose
- **Name:** AdaptiveFit (AI Workout Planner) (`VERIFIED`: `README.md`, `client/index.html`)
- **Purpose:** Full-stack personalized workout planning web app. Users complete a 7-step fitness profile, generate 7-day AI workout plans via Google Gemini, substitute exercises or regenerate individual days, log live workout sessions (stopwatch, sets/reps/duration, notes), view history/analytics, and generate deterministic-rule-guided adaptive plans (`VERIFIED`).

## 2. Technology Stack & Versions (`VERIFIED`)
- **Frontend (`client/`):** React `^19.2.8`, TypeScript `~6.0.2`, Vite `^8.3.0`, `react-router-dom` `^7.18.4`, `@tanstack/react-query` `^5.104.1`, `axios` `^1.20.0`, `zod` `^4.6.5`, `recharts` `^3.10.1`, Tailwind CSS v4 (`^4.3.3`), `oxlint` `^1.81.0`.
- **Backend (`server/`):** Node.js (20+), Express `^5.2.1`, TypeScript `^7.0.2`, Mongoose `^9.10.4` (MongoDB), `@google/generative-ai` `^0.24.1`, `jsonwebtoken` `^9.0.3`, `bcryptjs` `^3.0.3`, `cookie-parser` `^1.4.7`, `cors` `^2.8.6`, `helmet` `^8.3.0`, `express-rate-limit` `^8.7.0`, `zod` `^4.6.5`, `dotenv` `^18.0.5`.

## 3. Architecture & Directory Structure
- **Client (`client/src/`):**
  - `App.tsx`: `QueryClientProvider` + `BrowserRouter`; public routes (`/`, `/login`, `/register`) and protected routes (`/dashboard`, `/onboarding`, `/planner`, `/planner/:id`, `/workout`, `/workout/:planId/:dayIndex`, `/analytics`, `/history`) wrapped in `RequireAuth` + `AuthLayout`.
  - `api/client.ts`: Axios instance (`VITE_API_URL`, `withCredentials: true`).
  - `services/`: `authService.ts`, `profileService.ts`, `planService.ts`, `adaptationService.ts`, `workoutLogService.ts` (uses `fetch` + `updateQueues`), `analyticsService.ts`, `onboardingDraftService.ts` (`localStorage`).
  - `validation/onboarding.ts`: Zod schemas mirroring server `profileValidators.ts`.
  - `index.css`: Tailwind v4 `@theme` warm-stone tokens (`#f7f5f0` canvas, `#fdfcfa` surface, `#c2410c` ember accent, `Instrument Sans` + `IBM Plex Mono`).
- **Server (`server/src/`):**
  - `server.ts`: `helmet` → `cors` → `express.json` → `cookieParser` → global `rateLimit` → 6 routers → `/api/health` → 404 → 500 error handler → `connectDB()` + `listen`.
  - `middleware/authMiddleware.ts`: `requireAuth` reads `req.cookies.token`, verifies JWT, attaches `req.user`.
  - `models/`: `User`, `FitnessProfile`, `WorkoutPlan`, `WorkoutLog`.
  - `services/`: `authService.ts`, `profileService.ts`, `gemini.service.ts`, `planNormalizer.ts`, `workoutPlan.service.ts`, `workoutLog.service.ts`, `analyticsService.ts`, `prompts/workoutPlan.prompt.ts`, `adaptation/` (`performanceAnalyzer.ts`, `adaptation.rules.ts`, `adaptation.service.ts`).

## 4. Database Schema Overview (`VERIFIED`)
1. `users`: `name`, `email` (unique, lowercase), `passwordHash` (stripped in `toJSON`), timestamps.
2. `fitnessprofiles`: `userId` (unique FK → `User`), `goal`, `experienceLevel`, `trainingLocation`, `equipment[]`, `availableDays[]`, `sessionDuration`, `preferredActivities[]`, `excludedExercises[]`, `sport`, `sportName?`, `additionalNotes?`.
3. `workoutplans`: `userId` (FK → `User`), `title`, `summary`, `goal`, `experienceLevel`, `totalWeeks`, `weekNumber`, `status`, `days[7]` (embedded `WorkoutDay` with `dayIndex 0..6`, `dayName`, `focus`, `estimatedDuration`, `restDay`, `exercises[]`), `aiMetadata` (`model`, `promptVersion`, `generatedAt`, `generationDurationMs`, `generationType`, `generationKey`).
4. `workoutlogs`: `userId`, `planId`, `planDayId`, `dayIndex`, `workoutDate`, `dayName`, `focus`, `plannedDuration`, `actualDuration`, `status` (`in_progress`|`completed`|`abandoned`), `exercises[]` (embedded `WorkoutExerciseLog`), `startedAt`, `completedAt`. Partial unique index enforces at most one `in_progress` log per `(userId, planId, dayIndex)`.

## 5. API Endpoint Inventory (`VERIFIED`)
- **Health:** `GET /api/health`
- **Auth (`/api/auth`):** `POST /register`, `POST /login`, `POST /logout` (`requireAuth`), `GET /me` (`requireAuth`)
- **Profile (`/api/profile`):** `GET /` (`requireAuth`), `PUT /` (`requireAuth`)
- **Plans (`/api/plans`, all `requireAuth`):** `POST /generate` (rate-limited), `POST /generate-adaptive` (rate-limited), `POST /:planId/days/:dayIndex/exercises/:exerciseIndex/substitute`, `POST /:planId/days/:dayIndex/regenerate`, `GET /`, `GET /:id`, `DELETE /:id`
- **Adaptation (`/api/adaptation`, `requireAuth`):** `GET /summary`
- **Workouts (`/api/workouts`, all `requireAuth`):** `POST /start`, `GET /active/:planId/:dayIndex`, `GET /:id`, `PUT /:id`, `POST /:id/complete`, `POST /:id/abandon`, `GET /`
- **Analytics (`/api/analytics`, `requireAuth`):** `GET /?range=7d|30d|90d`

## 6. Important Business Logic & Data Flows (`VERIFIED`)
- **AI Plan Pipeline:** `FitnessProfile` → `<profile_data>` sanitized prompt → Gemini JSON (`gemini.service.ts`) → Zod `aiWorkoutPlanSchema` (1 controlled retry on failure) → `normalizeWorkoutPlan()` (enforces `monday=0..sunday=6`, strips rest-day exercises, deduplicates) → `WorkoutPlan.save()`.
- **Deterministic Adaptation:** `performanceAnalyzer.ts` evaluates last 42 days of `WorkoutLog` (`>= 3` logs required); `adaptation.rules.ts` outputs `BASELINE` / `PROGRESS` / `MAINTAIN` / `REDUCE` / `MODIFY` + `reasons[]`. Weekly `generationKey` prevents duplicate adaptive plans per ISO week.
- **Live Logging:** `Workout.tsx` + `workoutLogService.ts` merge local input state, update React Query cache optimistically, and serialize `PUT /api/workouts/:id` per workout ID via `updateQueues`.

## 7. Known Limitations, Debt & Unimplemented Items (`VERIFIED`)
- **Test runner broken:** `server/tsconfig.json` excludes `*.test.ts`, so `npm test` runs 0 tests. No frontend tests exist.
- **Analytics gaps:** `getStreak()` in `analyticsService.ts` is never called (`streaks` is always `undefined`/0 on UI); `cutoff` only filters `frequency` in `getSummary()`, not `completion`, `plannedVsActual`, or `exercisePerformance`.
- **Home equipment bug:** `enforceExerciseConstraints` (`workoutPlan.service.ts`) rejects `dumbbells`/`kettlebells`/`pull_up_bar` when `trainingLocation === 'home'`.
- **Security/Infra gaps:** Missing `app.set('trust proxy', 1)`, no auth brute-force limiter, no rate limiter on `/substitute` and `/regenerate`, `SameSite=none` without CSRF token, process-local `inFlightGenerations` `Set`.
- **Code hygiene:** Double validation middleware in `workoutLogController.ts`; `login` swallows all errors as `401`; `workoutLogService.ts` uses `fetch` instead of `apiClient`; unused client types (`exercise.ts`, `workoutExerciseLog.ts`, `analyticsSummary.ts`); draft key typo `adaptivedrift.onboarding.draft.`.
- **Not Implemented:** RBAC/admin roles, password reset/email verification, OAuth, per-set rep/weight tracking, background job queues, Docker/CI/CD.

## 8. Important File Paths
- `server/src/server.ts` — Express bootstrap, middleware, routing
- `server/src/services/workoutPlan.service.ts` — Plan generation, adaptive generation, substitution, day regeneration
- `server/src/services/gemini.service.ts` & `server/src/services/prompts/workoutPlan.prompt.ts` — LLM wrapper & prompt-injection defense
- `server/src/services/adaptation/` — Deterministic performance analyzer & rules engine
- `server/src/services/workoutLog.service.ts` & `server/src/services/analyticsService.ts` — Session logging & analytics aggregations
- `client/src/App.tsx` & `client/src/components/AuthLayout.tsx` — Routing & app shell
- `client/src/services/*.ts` & `client/src/validation/onboarding.ts` — React Query hooks & Zod schemas
- `client/src/index.css` — Tailwind v4 design tokens & `.af-*` components

---

## 9. Instructions for the Next AI Assistant

1. **Treat this documented implementation as the baseline.** Do not assume any `RECOMMENDATION` or `NOT IMPLEMENTED` item exists.
2. **Inspect target source files before editing**—especially `workoutPlan.service.ts`, `analyticsService.ts`, and `workoutLogService.ts`.
3. **Preserve existing layered architecture** (Routes → Middleware → Controllers → Services → Models on backend; Pages → Services/Hooks → `apiClient` on frontend).
4. **Identify all affected modules** across both `client/` and `server/` (types, validators, services, UI) before making schema or API changes.
5. **Maintain backward compatibility** with existing MongoDB documents (`FitnessProfile`, `WorkoutPlan`, `WorkoutLog` without `exerciseId`, etc.).
6. **Reuse existing utilities** (`apiClient`, `requireAuth`, `planNormalizer`, `PlanServiceError`, `.af-*` CSS classes).
7. **Fix `server/tsconfig.json` test compilation** and add tests for new functionality (`client` `npm run build && npm run lint`, `server` `npm run build && npm test`).
8. **Update `PROJECT_DOCUMENTATION/`** whenever significant architectural, schema, or API changes are made.
