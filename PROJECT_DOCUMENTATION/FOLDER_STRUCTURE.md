# Folder Structure

Complete directory tree of the repository (excluding `node_modules/`, `dist/`, and `.git/`), with responsibilities, dependencies, and usage status (`VERIFIED`).

```text
.
├── package.json
├── tsconfig.json
├── README.md
├── client/
│   ├── .env
│   ├── .env.example
│   ├── .oxlintrc.json
│   ├── index.html
│   ├── package.json
│   ├── package-lock.json
│   ├── postcss.config.js
│   ├── tsconfig.app.json
│   ├── tsconfig.json
│   ├── tsconfig.node.json
│   ├── vercel.json
│   ├── vite.config.ts
│   ├── public/
│   │   └── favicon.svg
│   └── src/
│       ├── App.tsx
│       ├── index.css
│       ├── main.tsx
│       ├── api/
│       │   └── client.ts
│       ├── components/
│       │   ├── AuthField.tsx
│       │   ├── AuthLayout.tsx
│       │   ├── AuthShell.tsx
│       │   ├── RequireAuth.tsx
│       │   ├── icons.tsx
│       │   ├── onboarding/
│       │   │   ├── OnboardingLayout.tsx
│       │   │   ├── OnboardingProgress.tsx
│       │   │   ├── SelectionCard.tsx
│       │   │   ├── StepAdditionalNotes.tsx
│       │   │   ├── StepAvailability.tsx
│       │   │   ├── StepEnvironment.tsx
│       │   │   ├── StepExperience.tsx
│       │   │   ├── StepGoal.tsx
│       │   │   ├── StepPreferences.tsx
│       │   │   └── StepSport.tsx
│       │   └── planner/
│       │       ├── ExerciseCard.tsx
│       │       ├── GeneratePlanButton.tsx
│       │       ├── PlanHeader.tsx
│       │       ├── RestDayCard.tsx
│       │       ├── WeekOverview.tsx
│       │       ├── WorkoutDayCard.tsx
│       │       └── format.ts
│       ├── pages/
│       │   ├── Analytics.tsx
│       │   ├── Dashboard.tsx
│       │   ├── History.tsx
│       │   ├── Home.tsx
│       │   ├── Login.tsx
│       │   ├── Onboarding.tsx
│       │   ├── Planner.tsx
│       │   ├── Register.tsx
│       │   └── Workout.tsx
│       ├── services/
│       │   ├── adaptationService.ts
│       │   ├── analyticsService.ts
│       │   ├── authService.ts
│       │   ├── onboardingDraftService.ts
│       │   ├── planService.ts
│       │   ├── profileService.ts
│       │   └── workoutLogService.ts
│       ├── types/
│       │   ├── adaptation.ts
│       │   ├── analytics.ts
│       │   ├── analyticsSummary.ts
│       │   ├── exercise.ts
│       │   ├── fitnessProfile.ts
│       │   ├── onboarding.ts
│       │   ├── user.ts
│       │   ├── workoutDay.ts
│       │   ├── workoutExerciseLog.ts
│       │   ├── workoutLog.ts
│       │   └── workoutPlan.ts
│       └── validation/
│           └── onboarding.ts
└── server/
    ├── .env
    ├── .env.example
    ├── __phase4Fixture.mjs
    ├── package.json
    ├── package-lock.json
    ├── tsconfig.json
    └── src/
        ├── server.ts
        ├── workoutPlanPhase6.test.ts
        ├── @types/
        │   └── express.d.ts
        ├── config/
        │   └── database.ts
        ├── controllers/
        │   ├── adaptationController.ts
        │   ├── authController.ts
        │   ├── planController.ts
        │   ├── profileController.ts
        │   └── workoutLogController.ts
        ├── middleware/
        │   └── authMiddleware.ts
        ├── models/
        │   ├── FitnessProfile.ts
        │   ├── User.ts
        │   ├── WorkoutLog.ts
        │   └── WorkoutPlan.ts
        ├── routes/
        │   ├── adaptationRoutes.ts
        │   ├── analyticsRoutes.ts
        │   ├── authRoutes.ts
        │   ├── planRoutes.ts
        │   ├── profileRoutes.ts
        │   └── workoutLogRoutes.ts
        ├── services/
        │   ├── analyticsService.ts
        │   ├── authService.ts
        │   ├── gemini.service.ts
        │   ├── planNormalizer.ts
        │   ├── profileService.ts
        │   ├── workoutLog.service.ts
        │   ├── workoutPlan.service.ts
        │   ├── adaptation/
        │   │   ├── adaptation.rules.ts
        │   │   ├── adaptation.service.ts
        │   │   ├── adaptation.test.ts
        │   │   ├── adaptation.types.ts
        │   │   ├── index.ts
        │   │   └── performanceAnalyzer.ts
        │   └── prompts/
        │       └── workoutPlan.prompt.ts
        └── validators/
            ├── authValidators.ts
            ├── profileValidators.ts
            ├── workoutLogValidators.ts
            └── workoutPlanValidators.ts
```

---

## Root Files

| Path | Responsibility | Status |
| --- | --- | --- |
| `package.json` | Holds root `typescript` devDependency; no workspace scripts | `VERIFIED` (minimal) |
| `tsconfig.json` | Root TypeScript config (`nodenext`, `strict: true`); not used by `client/` or `server/` builds | `VERIFIED` (unused by subprojects) |
| `README.md` | Setup, local run, build, and deployment documentation | `VERIFIED` (active) |

---

## Client Directory (`client/`)

| Path | Responsibility | Interactions / Dependencies | Status |
| --- | --- | --- | --- |
| `client/index.html` | HTML shell, Google Fonts (`Instrument Sans`, `IBM Plex Mono`), favicon, `#root` mount | Loaded by Vite | `VERIFIED` (active) |
| `client/vite.config.ts` | Vite 8 + `@vitejs/plugin-react`; binds `0.0.0.0:5173` (dev) / `4173` (preview) | Build & dev server | `VERIFIED` (active) |
| `client/vercel.json` | SPA fallback rewrite to `/index.html` for Vercel | Vercel deployment | `VERIFIED` (active) |
| `client/postcss.config.js` | Enables `@tailwindcss/postcss` and `autoprefixer` | Tailwind v4 CSS build | `VERIFIED` (active) |
| `client/.oxlintrc.json` | Configures `oxlint` (`react`, `typescript`, `oxc` plugins) | `npm run lint` | `VERIFIED` (active) |
| `client/src/main.tsx` | Mounts `<App />` and imports `index.css` | Entry point | `VERIFIED` (active) |
| `client/src/index.css` | Tailwind v4 `@theme` design tokens and `.af-*` component classes | Imported by `main.tsx` | `VERIFIED` (active) |
| `client/src/App.tsx` | Defines `QueryClientProvider` and all `BrowserRouter` routes | Imports all pages, `RequireAuth`, `AuthLayout` | `VERIFIED` (active) |
| `client/src/api/client.ts` | Configures Axios instance (`VITE_API_URL`, `withCredentials: true`) | Used by all client services except `workoutLogService.ts` | `VERIFIED` (active) |
| `client/src/components/AuthLayout.tsx` | Authenticated app shell (desktop sidebar, mobile drawer, nav links, logout) | Uses `useAuth`, `icons` | `VERIFIED` (active) |
| `client/src/components/AuthShell.tsx` | Shared card frame for `Login` and `Register` | Uses `BrandMark` | `VERIFIED` (active) |
| `client/src/components/AuthField.tsx` | `TextField`, `PasswordField` (show/hide toggle), `FormError` | Used by `Login`, `Register`, `Onboarding` | `VERIFIED` (active) |
| `client/src/components/RequireAuth.tsx` | Route guard redirecting unauthenticated users to `/login` | Wraps protected routes in `App.tsx` | `VERIFIED` (active) |
| `client/src/components/icons.tsx` | Uniform `1.5px` stroke SVG icon components + `BrandMark` | Used across shell, auth, onboarding, planner, pages | `VERIFIED` (active) |
| `client/src/components/onboarding/*` | 7-step wizard frame (`OnboardingLayout`, `OnboardingProgress`, `SelectionCard`) and step components | Used by `Onboarding.tsx` | `VERIFIED` (active) |
| `client/src/components/planner/*` | `PlanHeader`, `WeekOverview`, `WorkoutDayCard`, `ExerciseCard` (with substitute modal), `RestDayCard`, `GeneratePlanButton`, `format.ts` | Used by `Planner.tsx` (and `formatDate` by `History.tsx`) | `VERIFIED` (active) |
| `client/src/pages/Home.tsx` | Public landing page with asymmetric hero and coded weekly plan preview | Public route `/` | `VERIFIED` (active) |
| `client/src/pages/Login.tsx` & `Register.tsx` | Public authentication forms with client-side validation | Public routes `/login`, `/register` | `VERIFIED` (active) |
| `client/src/pages/Dashboard.tsx` | Overview of 7-day metrics, adaptive insights, and profile summary | Route `/dashboard` | `VERIFIED` (active) |
| `client/src/pages/Onboarding.tsx` | Multi-step fitness profile wizard with local draft persistence | Route `/onboarding` | `VERIFIED` (active) |
| `client/src/pages/Planner.tsx` | Plan list/generation view (`/planner`) and 7-day plan detail view (`/planner/:id`) | Routes `/planner`, `/planner/:id` | `VERIFIED` (active) |
| `client/src/pages/Workout.tsx` | Pre-start workout preview and live session logger with elapsed timer | Routes `/workout`, `/workout/:planId/:dayIndex` | `VERIFIED` (active) |
| `client/src/pages/Analytics.tsx` | Range-filtered (`7d`/`30d`/`90d`) progress charts and exercise performance table | Route `/analytics` | `VERIFIED` (active) |
| `client/src/pages/History.tsx` | Past workout logs list and detail modal | Route `/history` | `VERIFIED` (active) |
| `client/src/services/*.ts` | TanStack Query hooks + API wrappers for auth, profile, plans, adaptation, workout logs, analytics, and local drafts | Used by pages and components | `VERIFIED` (active) |
| `client/src/validation/onboarding.ts` | Zod schemas for onboarding steps, full payload, and localStorage draft recovery | Used by `Onboarding.tsx`, `onboardingDraftService.ts` | `VERIFIED` (active) |
| `client/src/types/exercise.ts` | Legacy `Exercise` type | Not imported anywhere | `VERIFIED` (**unused**) |
| `client/src/types/workoutExerciseLog.ts` | Duplicate `WorkoutExerciseLog` interface | Not imported anywhere (pages import from `workoutLog.ts`) | `VERIFIED` (**unused**) |
| `client/src/types/analyticsSummary.ts` | Legacy `AnalyticsSummary` with unimplemented fields (`totalCaloriesBurned`, `muscleGroupDistribution`) | Not imported anywhere | `VERIFIED` (**unused**) |

---

## Server Directory (`server/`)

| Path | Responsibility | Interactions / Dependencies | Status |
| --- | --- | --- | --- |
| `server/src/server.ts` | Express app setup, security middleware, route mounting, DB connect, error handlers | Entry point (`npm start`) | `VERIFIED` (active) |
| `server/src/config/database.ts` | Connects Mongoose to `MONGODB_URI` | Called by `server.ts` | `VERIFIED` (active) |
| `server/src/@types/express.d.ts` | Augments `Express.Request` with `user?: User` | TypeScript compilation | `VERIFIED` (active) |
| `server/src/middleware/authMiddleware.ts` | `requireAuth` extracts JWT from `req.cookies.token`, verifies it, attaches `req.user` | Used on protected routes | `VERIFIED` (active) |
| `server/src/models/*.ts` | Mongoose schemas: `User`, `FitnessProfile`, `WorkoutPlan`, `WorkoutLog` | Used by services and analytics | `VERIFIED` (active) |
| `server/src/routes/*.ts` | Route definitions for auth, profile, plans, adaptation, workouts, analytics | Mounted in `server.ts` | `VERIFIED` (active) |
| `server/src/controllers/*.ts` | Request parsing, auth check, service delegation, error shaping | Called by routes | `VERIFIED` (active) |
| `server/src/validators/*.ts` | Zod schemas for auth, profile, AI plan/substitution/regeneration, workout logs | Used by controllers and services | `VERIFIED` (active) |
| `server/src/services/authService.ts` | Password hashing (`bcryptjs`), JWT sign/verify, user lookup | Used by `authController`, `authMiddleware` | `VERIFIED` (active) |
| `server/src/services/profileService.ts` | Get and upsert `FitnessProfile` | Used by `profileController`, `workoutPlan.service` | `VERIFIED` (active) |
| `server/src/services/gemini.service.ts` | `@google/generative-ai` JSON wrapper, timeout/error classification, string-aware JSON extractor | Used by `workoutPlan.service` | `VERIFIED` (active) |
| `server/src/services/prompts/workoutPlan.prompt.ts` | Prompt builders + `<profile_data>` prompt-injection sanitizer + safety/JSON rules | Used by `workoutPlan.service` | `VERIFIED` (active) |
| `server/src/services/planNormalizer.ts` | Post-Zod normalization (day order, rest-day exercise stripping, deduplication, profile override) | Used by `workoutPlan.service` | `VERIFIED` (active) |
| `server/src/services/workoutPlan.service.ts` | Plan generation, adaptive generation, exercise substitution, day regeneration, CRUD, in-flight guards | Used by `planController`, `adaptationController` | `VERIFIED` (active) |
| `server/src/services/workoutLog.service.ts` | Start, get active, update, complete, abandon, and paginate workout logs | Used by `workoutLogController` | `VERIFIED` (active) |
| `server/src/services/analyticsService.ts` | MongoDB aggregation pipelines (`getSummary`, `mapRangeToCutoff`) and `getStreak` | `getSummary` active in `analyticsRoutes.ts`; `getStreak` **unused** | `PARTIALLY VERIFIED` |
| `server/src/services/adaptation/*` | Deterministic performance analyzer (`performanceAnalyzer.ts`), rules engine (`adaptation.rules.ts`), summary service (`adaptation.service.ts`) | Used by `adaptationController`, `workoutPlan.service` | `VERIFIED` (active) |
| `server/src/services/adaptation/adaptation.test.ts` | Unit tests for deterministic adaptation rules (using `node:test`) | Excluded from `tsc` by `server/tsconfig.json` | `VERIFIED` (excluded from build) |
| `server/src/workoutPlanPhase6.test.ts` | Unit tests for exercise substitution and day regeneration (using `node:test`) | Excluded from `tsc` by `server/tsconfig.json` | `VERIFIED` (excluded from build) |
| `server/__phase4Fixture.mjs` | Manual CLI script to seed a deterministic `WorkoutPlan` fixture for a test user | Standalone diagnostic fixture | `VERIFIED` (dev fixture) |
