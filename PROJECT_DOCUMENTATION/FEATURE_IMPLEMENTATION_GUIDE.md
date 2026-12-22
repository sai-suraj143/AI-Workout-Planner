# Feature Implementation Guide

## Feature 1: User Authentication & Session Management (`VERIFIED`)
- **What it does & Why:** Registers users, authenticates via password, maintains sessions via HTTP-only JWT cookie, and protects all private routes.
- **User Flow:** `/` (`Home.tsx`) → `/register` or `/login` → redirects to `/onboarding` (register) or `/dashboard` (login). Logout clears cookie and React Query `['user']` + `['profile']` caches.
- **Frontend:** `Login.tsx`, `Register.tsx`, `AuthShell.tsx`, `AuthField.tsx`, `RequireAuth.tsx`, `authService.ts` (`useRegister`, `useLogin`, `useLogout`, `useCurrentUser`, `useAuth`).
- **Backend:** `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`; `authController.ts`, `authService.ts`, `authMiddleware.ts`, `authValidators.ts`, `User` model.
- **Validation & Security:** Client-side email/password checks + server-side Zod (`registerSchema` enforces min 8 chars). Passwords hashed with `bcryptjs` (10 rounds).
- **Limitations:** No email verification, password reset, or refresh tokens; `login` catches non-Zod errors as generic `401`.

---

## Feature 2: 7-Step Fitness Profile Onboarding (`VERIFIED`)
- **What it does & Why:** Collects structured training constraints (goal, experience, location/equipment, days/duration, preferred/excluded exercises, sport, notes) required for AI planning.
- **User Flow:** Step-by-step wizard with progress bar, per-step validation, `localStorage` draft auto-save (`onboardingDraftService.ts`), and `Save profile` → `/dashboard`.
- **Frontend:** `Onboarding.tsx`, `components/onboarding/*`, `validation/onboarding.ts`, `profileService.ts`, `onboardingDraftService.ts`.
- **Backend:** `GET /api/profile`, `PUT /api/profile`; `profileController.ts`, `profileService.ts`, `profileValidators.ts`, `FitnessProfile` model.
- **Limitations:** LocalStorage key uses prefix `adaptivedrift.onboarding.draft.` (`onboardingDraftService.ts`).

---

## Feature 3: AI Weekly Plan Generation, Substitution & Day Regeneration (`VERIFIED`)
- **What it does & Why:** Generates a 7-day plan tailored to the user's `FitnessProfile`, and allows replacing single exercises or regenerating individual days without rewriting the whole week.
- **Frontend:** `Planner.tsx`, `components/planner/*`, `planService.ts`.
- **Backend:** `POST /api/plans/generate`, `POST /api/plans/:planId/days/:dayIndex/exercises/:exerciseIndex/substitute`, `POST /api/plans/:planId/days/:dayIndex/regenerate`, `GET /api/plans`, `GET /api/plans/:id`, `DELETE /api/plans/:id`; `planController.ts`, `workoutPlan.service.ts`, `gemini.service.ts`, `workoutPlan.prompt.ts`, `planNormalizer.ts`, `workoutPlanValidators.ts`, `WorkoutPlan` model.
- **Business Logic:**
  - Prompt-injection sanitization strips control chars and `<` `>` inside `<profile_data>` (`workoutPlan.prompt.ts`).
  - Controlled single retry (`MAX_AI_ATTEMPTS = 2`) on malformed JSON or Zod validation failure.
  - `normalizeWorkoutPlan` enforces `monday=0..sunday=6`, strips exercises from rest days, deduplicates exercise names, and overrides `goal`/`experienceLevel` from `FitnessProfile`.
  - Substitution & day regeneration lock out days that already have `in_progress`, `completed`, or `abandoned` `WorkoutLog` entries (`ensureDayIsModifiable`).
- **Known Limitations:** `enforceExerciseConstraints` rejects `dumbbells`, `kettlebells`, and `pull_up_bar` when `trainingLocation === 'home'`, even if those items are in `profile.equipment` (`workoutPlan.service.ts:207`). In-flight guards use process-local `Set<string>`.

```mermaid
sequenceDiagram
    actor User
    participant UI as Planner.tsx
    participant API as planController / workoutPlanService
    participant Gemini as geminiService
    participant DB as MongoDB

    User->>UI: Click "Generate plan"
    UI->>API: POST /api/plans/generate
    API->>DB: Load FitnessProfile
    API->>Gemini: generateJson(prompt) [Attempt 1]
    Gemini-->>API: JSON response
    alt Zod validation fails
        API->>Gemini: generateJson(prompt + validationIssues) [Attempt 2]
        Gemini-->>API: Corrected JSON
    end
    API->>API: normalizeWorkoutPlan()
    API->>DB: Save WorkoutPlan
    API-->>UI: 201 { plan }
    UI->>UI: Navigate to /planner/:id
```

---

## Feature 4: Live Workout Session Logging (`VERIFIED`)
- **What it does & Why:** Lets users preview a planned day, start a tracked session with a live elapsed stopwatch, log actual sets/reps/duration/notes per exercise, and complete or abandon the session.
- **Frontend:** `Workout.tsx`, `workoutLogService.ts` (uses native `fetch` with optimistic cache updates and per-workout `PUT` serialization queue `updateQueues`).
- **Backend:** `POST /api/workouts/start`, `GET /api/workouts/active/:planId/:dayIndex`, `GET /api/workouts/:id`, `PUT /api/workouts/:id`, `POST /api/workouts/:id/complete`, `POST /api/workouts/:id/abandon`; `workoutLogController.ts`, `workoutLog.service.ts`, `workoutLogValidators.ts`, `WorkoutLog` model.
- **Business Logic:**
  - Partial unique index on `WorkoutLog` prevents two `in_progress` logs for the same `(userId, planId, dayIndex)`.
  - `completeWorkout` / `abandonWorkout` compute `actualDuration` in minutes from `startedAt` to `now`.
  - `Workout.tsx` keeps local input state (`entrySetReps`, `entryReps`, `entrySeconds`, `entryNotes`) merged via `withEntries()` to prevent stale query responses from dropping keystrokes.
- **Known Limitations:** Rep-based logging stores a single `actualReps` number (the last set's reps) rather than per-set rep arrays (`workoutLog.service.ts`, `Workout.tsx`). Navigating directly to `/workout` without params redirects to `/planner`.

```mermaid
sequenceDiagram
    actor User
    participant UI as Workout.tsx
    participant Hook as workoutLogService.ts
    participant API as workoutLogController / Service
    participant DB as MongoDB (WorkoutLog)

    User->>UI: Click "Start workout"
    UI->>Hook: useStartWorkout(planId, dayIndex)
    Hook->>API: POST /api/workouts/start
    API->>DB: Insert WorkoutLog (status: in_progress)
    API-->>UI: 201 { workoutLog }
    loop Each set/note input
        User->>UI: Type reps or notes
        UI->>Hook: useUpdateWorkout (optimistic + serialized PUT queue)
        Hook->>API: PUT /api/workouts/:id
        API->>DB: Save updated exercises
    end
    User->>UI: Click "Complete workout"
    UI->>API: POST /api/workouts/:id/complete
    API->>DB: Update status='completed', completedAt, actualDuration
    API-->>UI: 200 { workoutLog }
    UI->>UI: Navigate to /history
```

---

## Feature 5: Workout History & Progress Analytics (`PARTIALLY VERIFIED`)
- **What it does & Why:** Displays past sessions with exercise-level planned-vs-actual tables (`History.tsx`) and visual progress charts (`Analytics.tsx`).
- **Frontend:** `History.tsx`, `Analytics.tsx`, `analyticsService.ts`, `workoutLogService.ts`.
- **Backend:** `GET /api/workouts`, `GET /api/analytics?range=7d|30d|90d`; `analyticsRoutes.ts`, `analyticsService.ts`.
- **Known Limitations:**
  - `getSummary()` in `analyticsService.ts` only applies `cutoff` to `frequency`; `completion`, `totalWorkouts`, `plannedVsActual`, `exercisePerformance`, and `recentActivity` aggregate across all time regardless of selected range (`7d`/`30d`/`90d`).
  - `getStreak()` is implemented in `analyticsService.ts` but never called; `analytics.streaks` is missing from `GET /api/analytics`, so `Dashboard.tsx` and `Analytics.tsx` always display `0` for streaks (`VERIFIED`).

---

## Feature 6: Deterministic Adaptation Engine (`VERIFIED`)
- **What it does & Why:** Evaluates recent 42-day workout logs deterministically (without LLM guesswork) to decide `BASELINE`, `PROGRESS`, `MAINTAIN`, `REDUCE`, or `MODIFY`, then feeds that decision as the governing constraint to Gemini when generating an adaptive week.
- **Frontend:** `Dashboard.tsx`, `adaptationService.ts`.
- **Backend:** `GET /api/adaptation/summary`, `POST /api/plans/generate-adaptive`; `adaptationController.ts`, `adaptation.service.ts`, `performanceAnalyzer.ts`, `adaptation.rules.ts`, `workoutPlan.service.ts`.
- **Business Logic:**
  - Requires `>= 3` workouts in the last 42 days (`historyAvailable`), otherwise returns `BASELINE` / `INSUFFICIENT_DATA`.
  - Computes `completionRate`, `recentAdherence`, `recentConsistency`, `consecutiveSuccessfulSessions`, and `recentTrend` (`IMPROVING`/`STABLE`/`DECLINING` via `±12%` delta between earlier and later halves).
  - Prevents duplicate adaptive plans in the same ISO week via `aiMetadata.generationKey` (`${userId}:${mondayISO}:${ADAPTIVE_PROMPT_VERSION}`).
