# Backend Deep Dive

## 1. Server Entry Point & Middleware Order (`VERIFIED`: `server/src/server.ts`)
1. `dotenv.config()` loads `.env`; warns if any of `NODE_ENV`, `PORT`, `MONGODB_URI`, `JWT_SECRET`, `GEMINI_API_KEY`, `CLIENT_URL` are missing.
2. `helmet()` sets security headers.
3. `cors(corsOptions)` validates `Origin` against `CLIENT_URL` + localhost `5173`/`5174` with `credentials: true`.
4. `express.json()` parses JSON request bodies.
5. `cookieParser()` populates `req.cookies`.
6. Global `rateLimit` (`100` req / `15` min per IP).
7. Routers mounted: `/api/auth`, `/api/profile`, `/api/plans`, `/api/adaptation`, `/api/workouts`, `/api/analytics`.
8. `GET /api/health` health check endpoint.
9. 404 catch-all handler (`{ success: false, message: 'Route not found' }`).
10. Global error handler `(err, _req, res, _next)` logs `err.stack` and returns `500 Internal Server Error`.
11. `startServer()` awaits `connectDB()` (`server/src/config/database.ts`) then binds `app.listen(PORT, '0.0.0.0')`.

## 2. Routing, Controllers & Data Access (`VERIFIED`)
- **Pattern:** Express `Router` → `requireAuth` middleware → thin controller → domain service → Mongoose `Model` (`User`, `FitnessProfile`, `WorkoutPlan`, `WorkoutLog`). There is no separate repository layer; services call Mongoose models directly.
- **Exception:** `analyticsRoutes.ts` validates `req.query.range` with Zod and calls `analyticsService.getSummary()` directly without a controller file.
- **Double Validation Quirk:** `workoutLogRoutes.ts` attaches `validateStartWorkout` and `validateUpdateWorkout` as route middleware, and `workoutLogController.ts` invokes them a second time inside `startWorkout` and `updateWorkout`.

## 3. Core Services & Algorithms (`VERIFIED`)
- **Gemini Integration (`gemini.service.ts`):**
  - Uses `@google/generative-ai` with `temperature: 0.5`, `topP: 0.9`, `topK: 40`, `maxOutputTokens: 8192`, `responseMimeType: 'application/json'`, and `45_000` ms timeout.
  - `extractJsonObject()` strips optional markdown fences and performs a string-aware brace scan to extract the first complete JSON object.
  - Classifies SDK/HTTP errors into `GeminiFailureKind` (`not_configured`, `timeout`, `rate_limited`, `credentials`, `blocked`, `unavailable`, `malformed_json`).
- **Plan Generation & Normalization (`workoutPlan.service.ts`, `planNormalizer.ts`):**
  - In-memory `Set<string>` guards (`inFlightGenerations`, `inFlightExerciseSubstitutions`, `inFlightDayRegenerations`) prevent concurrent duplicate AI calls per user/target.
  - Runs up to `MAX_AI_ATTEMPTS = 2` on `malformed_json` or Zod validation failures; fast-fails on config/credential/timeout/rate-limit errors.
  - `normalizeWorkoutPlan()` sorts days `monday..sunday` (`0..6`), empties rest-day exercises, deduplicates exercises within a day, and sets `goal`/`experienceLevel` from `FitnessProfile`.
- **Deterministic Adaptation (`services/adaptation/`):**
  - `performanceAnalyzer.ts` filters logs to the past 42 days, calculates `completionRate`, `exerciseCompletionRate`, `recentAdherence`, `recentConsistency`, `consecutiveSuccessfulSessions`, and `recentTrend` (`IMPROVING` / `STABLE` / `DECLINING` / `UNKNOWN`).
  - `adaptation.rules.ts` maps those metrics to `BASELINE`, `PROGRESS`, `MAINTAIN`, `REDUCE`, or `MODIFY` with up to 6 human-readable `reasons`.

## 4. Background Jobs, Scheduling & Logging (`VERIFIED`)
- **Background Jobs / Cron / Queues:** `NOT IMPLEMENTED` — all operations execute synchronously within HTTP request lifecycles.
- **File Processing:** `NOT IMPLEMENTED`.
- **Logging:** Uses standard `console.log`, `console.warn`, and `console.error` across `server.ts`, `database.ts`, `gemini.service.ts`, `workoutPlan.service.ts`, and `analyticsRoutes.ts` (no structured logger like Pino or Winston).
