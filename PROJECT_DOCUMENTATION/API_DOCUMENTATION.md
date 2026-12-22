# API Documentation

All API routes are mounted under `/api` in `server/src/server.ts` (`VERIFIED`). Protected routes use `requireAuth` (`server/src/middleware/authMiddleware.ts`), which verifies the `token` HTTP-only cookie and scopes all queries to `req.user._id`.

---

## 1. Health Endpoint

### `GET /api/health`
- **Auth:** Public (`VERIFIED`: `server/src/server.ts`)
- **Success Response (`200`):** `{ success: true, message: "AI Workout Planner API is running", timestamp: "<ISO>", environment: "<NODE_ENV>" }`

---

## 2. Authentication (`/api/auth` — `server/src/routes/authRoutes.ts`)

| Method | Path | Auth | Controller | Request Body / Validation | Success Response | Error Responses |
| --- | --- | --- | --- | --- | --- | --- |
| `POST` | `/api/auth/register` | Public | `authController.register` | `{ name, email, password }` (`registerSchema`: `password >= 8`) | `201`: `{ success: true, user: { id, name, email } }` + `Set-Cookie: token` | `400` ZodError; `409` email exists; `500` |
| `POST` | `/api/auth/login` | Public | `authController.login` | `{ email, password }` (`loginSchema`) | `200`: `{ success: true, user: { id, name, email } }` + `Set-Cookie: token` | `400` ZodError; `401` `Invalid credentials` (note: catches all non-Zod errors as 401) |
| `POST` | `/api/auth/logout` | `requireAuth` | `authController.logout` | None | `200`: `{ success: true, message: "Logged out" }` + clears `token` cookie | `401` unauthenticated |
| `GET` | `/api/auth/me` | `requireAuth` | `authController.me` | None | `200`: `{ success: true, user: { id, name, email } }` | `401` unauthenticated |

---

## 3. Fitness Profile (`/api/profile` — `server/src/routes/profileRoutes.ts`)

| Method | Path | Auth | Controller | Validation | DB Operations | Success Response | Error Responses |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `GET` | `/api/profile` | `requireAuth` | `profileController.getProfile` | None | `FitnessProfile.findOne({ userId })` | `200`: `{ success: true, profile }` | `401`; `404` profile not found |
| `PUT` | `/api/profile` | `requireAuth` | `profileController.createOrUpdateProfile` | `fitnessProfileSchema` (`superRefine`: `sport === 'other'` requires `sportName`) | `User.findById` + `FitnessProfile` upsert | `200`: `{ success: true, profile }` | `400` Zod issue message; `401`; `500` |

---

## 4. Workout Plans (`/api/plans` — `server/src/routes/planRoutes.ts`)

All routes require `requireAuth`. `POST /generate` and `POST /generate-adaptive` additionally apply `generatePlanLimiter` (10 requests per 15 min per IP, returning `429`).

| Method | Path | Controller & Service | Request Body / Params | DB & External Operations | Success Response | Error Responses |
| --- | --- | --- | --- | --- | --- | --- |
| `POST` | `/api/plans/generate` | `planController.generatePlan` → `workoutPlanService.generateForUser` | None | Reads `FitnessProfile`; calls Gemini (up to 2 attempts); validates with `aiWorkoutPlanSchema`; normalizes; saves `WorkoutPlan` | `201`: `{ success: true, plan }` | `400` (`profile_missing`/`profile_incomplete`); `401`; `409` (`generation_in_progress`); `429`; `502` (`ai_invalid`/`ai_blocked`/`ai_malformed_json`); `503` (`ai_not_configured`/`ai_credentials`); `504` (`ai_timeout`) |
| `POST` | `/api/plans/generate-adaptive` | `planController.generateAdaptivePlan` → `adaptationController.generateAdaptivePlan` → `workoutPlanService.generateAdaptiveForUser` | None | Reads `FitnessProfile` + `WorkoutLog[]`; runs `evaluateAdaptationDecision`; checks duplicate `generationKey` for current ISO week; calls Gemini; saves `WorkoutPlan` | `201`: `{ success: true, plan, adaptation: { summary, adherence, trend, decision, reasons, historyAvailable } }` | Same as `/generate`, plus `409` (`duplicate_generation` if adaptive plan already exists this week) |
| `POST` | `/api/plans/:planId/days/:dayIndex/exercises/:exerciseIndex/substitute` | `planController.substituteExercise` → `workoutPlanService.substituteExerciseForUser` | Body: `{ reason, notes? }` (`exerciseSubstitutionRequestSchema`) | Checks plan ownership, `WorkoutLog` status (`409` if `in_progress`/`completed`/`abandoned`), calls Gemini, validates `exerciseReplacementResultSchema` + `enforceExerciseConstraints`, updates `$set` on `days.{dayIndex}.exercises.{exerciseIndex}` | `200`: `{ success: true, day, exercise, plan }` | `400` (`invalid_day`, `invalid_exercise`, `excluded_exercise`, `equipment_unavailable`, `training_location_mismatch`, `duplicate_exercise`, `goal_mismatch`); `404`; `409` (`active_workout`, `completed_day`, `duplicate_request`); `502` |
| `POST` | `/api/plans/:planId/days/:dayIndex/regenerate` | `planController.regenerateDay` → `workoutPlanService.regenerateDayForUser` | Body: `{ reason?, notes? }` (`dayRegenerationRequestSchema`) | Checks plan ownership, `WorkoutLog` status, calls Gemini, validates `dayRegenerationResultSchema`, updates `$set` on `days.{dayIndex}` | `200`: `{ success: true, day, plan }` | `400`; `404`; `409`; `502` |
| `GET` | `/api/plans` | `planController.getPlans` → `workoutPlanService.listForUser` | None | `WorkoutPlan.find({ userId }).sort({ createdAt: -1 })` | `200`: `{ success: true, plans }` | `401` |
| `GET` | `/api/plans/:id` | `planController.getPlanById` → `workoutPlanService.getForUser` | Param `id` | `WorkoutPlan.findOne({ _id: id, userId })` | `200`: `{ success: true, plan }` | `401`; `404` |
| `DELETE` | `/api/plans/:id` | `planController.deletePlan` → `workoutPlanService.deleteForUser` | Param `id` | `WorkoutPlan.findOneAndDelete({ _id: id, userId })` | `200`: `{ success: true, message: "Workout plan deleted successfully" }` | `401`; `404` |

---

## 5. Adaptation (`/api/adaptation` — `server/src/routes/adaptationRoutes.ts`)

| Method | Path | Auth | Controller & Service | DB Operations | Success Response |
| --- | --- | --- | --- | --- | --- |
| `GET` | `/api/adaptation/summary` | `requireAuth` | `adaptationController.getAdaptationSummary` → `getAdaptationSummaryForUser` | Reads `FitnessProfile` and `WorkoutLog[]` for `userId`; runs `evaluateAdaptationDecision` | `200`: `{ success: true, summary, adherence, trend, decision, reasons, historyAvailable }` |

---

## 6. Workout Logs (`/api/workouts` — `server/src/routes/workoutLogRoutes.ts`)

All routes require `requireAuth`.

| Method | Path | Controller & Service | Validation / Params | DB Operations | Success Response | Error Responses |
| --- | --- | --- | --- | --- | --- | --- |
| `POST` | `/api/workouts/start` | `workoutLogController.startWorkout` → `workoutLogService.startWorkout` | `validateStartWorkout`: `{ planId, dayIndex }` | Verifies plan ownership, non-rest day, no active log; inserts `WorkoutLog` | `201`: `{ success: true, workoutLog }` | `400` (`invalid_day_index`, `rest_day`); `404` (`plan_not_found`); `409` (`active_workout_exists`) |
| `GET` | `/api/workouts/active/:planId/:dayIndex` | `workoutLogController.getActiveWorkout` → `workoutLogService.getActiveWorkout` | Params `planId`, `dayIndex` (`0..6`) | `WorkoutLog.findOne({ userId, planId, dayIndex, status: 'in_progress' })` | `200`: `{ success: true, workoutLog }` (`null` if none) | `400` invalid params; `401` |
| `GET` | `/api/workouts/:id` | `workoutLogController.getWorkoutById` | Param `id` | `WorkoutLog.findOne({ _id: id, userId })` | `200`: `{ success: true, workoutLog }` | `400`; `401`; `404` |
| `PUT` | `/api/workouts/:id` | `workoutLogController.updateWorkout` → `workoutLogService.updateWorkout` | `validateUpdateWorkout`: `{ actualDuration?, exercises?, notes? }` | Updates `in_progress` log only | `200`: `{ success: true, workoutLog }` | `400` (`invalid_workout_status`); `404` |
| `POST` | `/api/workouts/:id/complete` | `workoutLogController.completeWorkout` → `workoutLogService.completeWorkout` | Param `id` | Atomic `findOneAndUpdate` setting `status: 'completed'`, `completedAt`, `actualDuration` | `200`: `{ success: true, workoutLog }` | `400` (`invalid_workout_status`); `404` |
| `POST` | `/api/workouts/:id/abandon` | `workoutLogController.abandonWorkout` → `workoutLogService.abandonWorkout` | Param `id` | Atomic `findOneAndUpdate` setting `status: 'abandoned'`, `actualDuration` | `200`: `{ success: true, workoutLog }` | `400` (`invalid_workout_status`); `404` |
| `GET` | `/api/workouts` | `workoutLogController.getWorkoutHistory` → `workoutLogService.getWorkoutHistory` | Query `limit` (default 20), `offset` (default 0) | `WorkoutLog.find({ userId }).sort({ createdAt: -1 }).skip(offset).limit(limit)` | `200`: `{ success: true, workoutLogs }` | `401` |

---

## 7. Analytics (`/api/analytics` — `server/src/routes/analyticsRoutes.ts`)

| Method | Path | Auth | Handler & Service | Query Params | DB Operations | Success Response | Error Responses |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `GET` | `/api/analytics` | `requireAuth` | Inline route handler → `analyticsService.getSummary` | `range` matching `/^\d+[dDwWmM]$/` (e.g. `7d`, `30d`, `90d`) | Multiple `WorkoutLog.aggregate` queries + `countDocuments` + `find` | `200`: `{ success: true, analytics: { totalWorkouts, completedWorkouts, abandonedWorkouts, inProgressWorkouts, completionRate, totalPlannedMinutes, totalActualMinutes, averageActualMinutes, frequency, plannedVsActual, completion, exercisePerformance, recentActivity } }` *(Note: `streaks` is NOT returned by `getSummary`)* | `400` invalid range; `401`; `500` |

---

## 8. End-to-End Request Trace: Generate Plan

1. **Frontend:** User clicks `"Generate plan"` in `Planner.tsx` (`GeneratePlanButton`) → calls `useGeneratePlan().mutateAsync()` (`client/src/services/planService.ts`).
2. **HTTP:** `apiClient.post('/plans/generate')` sends `POST /api/plans/generate` with `withCredentials: true` (`token` cookie).
3. **Backend Middleware:** `requireAuth` verifies JWT and attaches `req.user`; `generatePlanLimiter` checks IP quota.
4. **Controller & Service:** `planController.generatePlan` calls `workoutPlanService.generateForUser(userId)` → acquires `inFlightGenerations` lock → loads `FitnessProfile` → builds sanitized prompt (`buildWorkoutPlanPrompt`) → calls `geminiService.generateJson()` → parses JSON → validates with `validateAiWorkoutPlan()` (1 retry on failure) → normalizes with `normalizeWorkoutPlan()` → saves `WorkoutPlan`.
5. **Response:** Returns `201 { success: true, plan }`. Frontend caches `['plan', userId, plan._id]`, invalidates `['plans']`, and navigates to `/planner/${plan._id}`.
