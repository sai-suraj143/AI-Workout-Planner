# Future Development Roadmap

> **IMPORTANT:** Every item in this document is a `RECOMMENDATION` for future work, NOT an existing feature.

---

## Phase 1: Reliability & Stability (`RECOMMENDATION`)
1. **Fix Server Test Execution & Add Integration Tests:**
   - *Problem:* `server/tsconfig.json` excludes `*.test.ts`, so `npm test` runs 0 tests.
   - *Changes:* Create `tsconfig.test.json` (or run `node --test` via `tsx` / separate test build), add API integration tests (supertest + in-memory MongoDB) and client Vitest/RTL tests.
   - *Affected:* `server/tsconfig.json`, `server/package.json`, `client/package.json`. Complexity: Low.
2. **Wire `getStreak()` and Range Filtering into `GET /api/analytics`:**
   - *Problem:* `streaks` is always `undefined` and `range` (`7d`/`30d`/`90d`) only filters `frequency`.
   - *Changes:* Call `getStreak(userId)` in `analyticsRoutes.ts` / `getSummary()` and apply `{ workoutDate: { $gte: cutoff } }` across all summary aggregations.
   - *Affected:* `server/src/services/analyticsService.ts`, `server/src/routes/analyticsRoutes.ts`. Complexity: Low.
3. **Fix Home Equipment Constraint & Double Middleware:**
   - *Problem:* `enforceExerciseConstraints` blocks home dumbbells/kettlebells/pull-up bars; `workoutLogController` validates twice.
   - *Changes:* Remove hardcoded `home` equipment blocklist (rely on `profile.equipment` allowlist); remove manual `validateStartWorkout`/`validateUpdateWorkout` calls inside `workoutLogController.ts`. Complexity: Low.

## Phase 2: Architecture Improvements (`RECOMMENDATION`)
1. **Unify Client HTTP Layer:**
   - *Problem:* `workoutLogService.ts` uses raw `fetch` while other services use `apiClient` (Axios).
   - *Changes:* Migrate `workoutLogService.ts` to `apiClient` while preserving `updateQueues` and optimistic `onMutate` rollback. Complexity: Low.
2. **Per-Set Logging Schema:**
   - *Problem:* `WorkoutExerciseLog` only stores scalar `actualSets`/`actualReps`.
   - *Changes:* Add optional `sets: [{ setNumber, actualReps, weight, completed }]` to `WorkoutLog.ts`, `workoutLogValidators.ts`, and `Workout.tsx` (with backward compatibility for existing logs). Complexity: Medium.
3. **Extract `analyticsController.ts` & Structured Logging:**
   - *Problem:* `analyticsRoutes.ts` embeds handler logic and `server/` uses `console.*`.
   - *Changes:* Add `analyticsController.ts` and `pino` / `morgan` request logging. Complexity: Low.

## Phase 3: Advanced Features (`RECOMMENDATION`)
1. **Password Reset & Email Verification:** Add token-based reset/verification endpoints and mailer service (e.g., Resend/Nodemailer). Complexity: Medium.
2. **Weight / RPE Tracking & Progressive Overload:** Track load (`kg`/`lbs`) and perceived exertion in `WorkoutLog` and feed into `performanceAnalyzer.ts`. Complexity: Medium–High.
3. **Multi-Week Program Progression & Plan Export:** Support multi-week meso-cycles and PDF/CSV export. Complexity: Medium.

## Phase 4: Scalability & Performance (`RECOMMENDATION`)
1. **Route-Level Code Splitting:** Lazy-load `Analytics.tsx` (which bundles `recharts`) and secondary pages in `client/src/App.tsx` via `React.lazy`. Complexity: Low.
2. **Distributed Rate Limiting & In-Flight Locks:** Move `inFlightGenerations` and `express-rate-limit` store to Redis for multi-instance horizontal scaling. Complexity: Medium.

## Phase 5: Production Readiness (`RECOMMENDATION`)
1. **Security Hardening:** Add `app.set('trust proxy', 1)`, dedicated brute-force rate limiters on `/api/auth/login` and `/register`, `generatePlanLimiter` on `/substitute` and `/regenerate`, and CSRF protection (or same-domain API proxy on Vercel). Complexity: Medium.
2. **CI/CD & Containerization:** Add GitHub Actions workflow (`client` build + lint, `server` build + test) and `Dockerfile`s for reproducible deployments. Complexity: Low–Medium.
