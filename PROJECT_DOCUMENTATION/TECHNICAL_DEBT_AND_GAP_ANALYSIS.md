# Technical Debt & Gap Analysis

All findings below are `VERIFIED` directly from the source codebase unless marked otherwise.

---

## CRITICAL

1. **Automated Test Suite Discovers Zero Tests (`server/tsconfig.json`, `server/package.json`)**
   - **Evidence:** `server/package.json` defines `"test": "npm run build && node --test dist/**/*.test.js"`, while `server/tsconfig.json` excludes `"src/**/*.test.ts"`. Both `adaptation.test.ts` and `workoutPlanPhase6.test.ts` are never compiled or executed by `npm test`, and the frontend has no test suite at all.
   - **Impact:** Regressions in auth, plan validation, workout logging, and analytics go undetected.

2. **Analytics Streaks Never Returned & Date Range Filter Partially Ignored (`server/src/services/analyticsService.ts`, `server/src/routes/analyticsRoutes.ts`)**
   - **Evidence:** `getStreak(userId)` is defined and exported in `analyticsService.ts:264-330` but is never called by `analyticsRoutes.ts` or `getSummary()`. Frontend (`Dashboard.tsx`, `Analytics.tsx`) reads `analytics.streaks`, which is always `undefined` (renders `0`). Additionally, `getSummary()` only passes `cutoff` to the `frequency` aggregation (`analyticsService.ts:154`); `completion`, `totalWorkouts`, `plannedVsActual`, `exercisePerformance`, and `recentActivity` ignore `cutoff` and aggregate all-time data regardless of `7d`/`30d`/`90d`.

---

## HIGH

3. **Home Training Equipment Constraint Contradicts Profile (`server/src/services/workoutPlan.service.ts:207-209`)**
   - **Evidence:** `enforceExerciseConstraints()` rejects substitutions with `dumbbells`, `kettlebells`, or `pull_up_bar` whenever `profile.trainingLocation === 'home'`, even if the user explicitly selected `Dumbbells` or `Pull-up bar` in `equipment` during onboarding.

4. **Missing `trust proxy` Configuration for Production Rate Limiting (`server/src/server.ts`)**
   - **Evidence:** `express-rate-limit` is applied globally (`server.ts:50-56`) and on AI plan generation (`planRoutes.ts:18-28`), but `app.set('trust proxy', 1)` is not set. Behind Render or any reverse proxy, all users share the proxy's IP for rate limiting.

5. **AI Substitution & Day Regeneration Endpoints Lack Rate Limiting (`server/src/routes/planRoutes.ts:37-40`)**
   - **Evidence:** `generatePlanLimiter` is attached to `/generate` and `/generate-adaptive`, but `/substitute` and `/regenerate` invoke Gemini without `generatePlanLimiter`.

6. **Cross-Origin Cookie & Missing CSRF Token (`server/src/controllers/authController.ts:7-15`)**
   - **Evidence:** Production sets `sameSite: 'none', secure: true` for cross-origin Vercel → Render requests with no CSRF token.

---

## MEDIUM

7. **Double Validation Middleware Execution (`server/src/routes/workoutLogRoutes.ts`, `server/src/controllers/workoutLogController.ts`)**
   - **Evidence:** `workoutLogRoutes.ts:20,29` runs `validateStartWorkout` / `validateUpdateWorkout` as route middleware, and `workoutLogController.ts:26,95` invokes them a second time inside the controller callbacks.

8. **Login Swallows All Errors as `401 Invalid credentials` (`server/src/controllers/authController.ts:69-76`)**
   - **Evidence:** `login` catches non-Zod errors (including missing `JWT_SECRET` or MongoDB connection drops) and returns `401 Invalid credentials` instead of forwarding to `next(error)`.

9. **Inconsistent Frontend HTTP Clients (`client/src/services/workoutLogService.ts` vs `client/src/api/client.ts`)**
   - **Evidence:** `workoutLogService.ts` uses raw `fetch` with duplicated `VITE_API_URL` checks, whereas all other 5 API services use the shared Axios `apiClient`.

10. **Rep-Based Workout Logging Only Persists Last Set's Reps (`client/src/pages/Workout.tsx`, `server/src/services/workoutLog.service.ts`)**
    - **Evidence:** `completeSet(exerciseIndex, setNumber, actualReps)` overwrites `actualSets` and a single scalar `actualReps`, rather than storing per-set rep counts.

11. **In-Memory Concurrency Guards (`server/src/services/workoutPlan.service.ts:64-66`)**
    - **Evidence:** `inFlightGenerations`, `inFlightExerciseSubstitutions`, and `inFlightDayRegenerations` use process-local `Set<string>`, which will not coordinate across multiple Node instances.

12. **Auth Rate Limiting & Large Client Bundle (`server/src/routes/authRoutes.ts`, `client/src/App.tsx`)**
    - **Evidence:** `/api/auth/login` and `/api/auth/register` have no dedicated brute-force limiter; Vite builds a single ~924 kB JS chunk without `React.lazy` route splitting.

---

## LOW

13. **Unused / Duplicate Client Type Files (`client/src/types/`)**
    - **Evidence:** `exercise.ts`, `workoutExerciseLog.ts`, and `analyticsSummary.ts` are never imported anywhere.
14. **Naming Typo in LocalStorage Draft Key (`client/src/services/onboardingDraftService.ts:17`)**
    - **Evidence:** Prefix is `'adaptivedrift.onboarding.draft.'` instead of `adaptivefit`.
15. **Unused Root `tsconfig.json` & Pre-existing `oxlint` Warning (`tsconfig.json`, `client/src/pages/Workout.tsx:50`)**
    - **Evidence:** Root `tsconfig.json` is unused by `client/` and `server/`; `Workout.tsx` has 1 `react(set-state-in-effect)` warning in `oxlint`.
16. **Orphan Diagnostic Fixture (`server/__phase4Fixture.mjs`)**
    - **Evidence:** Temporary Phase 4 seeding script remains in `server/`.
