# Project Overview

**Evidence Legend:** Every technical claim in this documentation is marked with `VERIFIED` (confirmed directly in source code), `PARTIALLY VERIFIED` (implemented in part or with incomplete wiring), `UNVERIFIED` (cannot be established from static inspection alone), `NOT IMPLEMENTED` (absent from codebase), or `RECOMMENDATION` (proposed improvement).

---

## 1. Project Identity

- **Project Name:** AI Workout Planner / AdaptiveFit (`VERIFIED`: `README.md`, `client/index.html`, `server/src/server.ts`)
- **Repository Structure:** Dual-package monorepo-style workspace (`client/` and `server/`) without a shared workspace manager (`VERIFIED`: root `package.json` contains only `typescript: ^7.0.2`).

## 2. Project Purpose & Problem Statement

AdaptiveFit is a full-stack web application that generates personalized 7-day workout plans using Google Gemini, enables users to log live workout sessions (sets, reps, duration, and notes), tracks historical completion and performance analytics, and evaluates adherence/trend signals to adapt subsequent weekly plans (`VERIFIED`: `README.md`, `server/src/services/workoutPlan.service.ts`, `server/src/services/workoutLog.service.ts`, `server/src/services/adaptation/`).

**Problem Statement:**
- Generic workout templates do not account for an individual's equipment, training location, available days, session duration, excluded exercises, or sport focus.
- Static plans do not adapt when users consistently complete, struggle with, or abandon sessions.
- AdaptiveFit solves this by combining a structured fitness profile wizard, constrained/validated LLM plan generation, live session logging, and a deterministic adaptation engine (`VERIFIED`).

## 3. Target Audience

- **Primary Users:** Individual trainees (beginners, intermediate, and advanced) training at home, at a gym, or both, including general fitness users and athletes in sports such as cricket, football, basketball, tennis, or custom sports (`VERIFIED`: `server/src/models/FitnessProfile.ts`, `client/src/components/onboarding/`).
- **Administrative / Multi-Tenant Roles:** `NOT IMPLEMENTED` — there is no admin role, coach role, or RBAC system (`VERIFIED`: `server/src/models/User.ts`).

## 4. Main Use Cases

1. **Account Registration & Authentication:** Register with name/email/password, log in via HTTP-only JWT cookie, persist session via `/api/auth/me`, and log out (`VERIFIED`: `client/src/services/authService.ts`, `server/src/controllers/authController.ts`).
2. **Fitness Profile Onboarding:** Complete or edit a 7-step training profile (goal, experience level, training location & equipment, available days & duration, preferred activities & excluded exercises, sport, and notes) with local draft persistence (`VERIFIED`: `client/src/pages/Onboarding.tsx`, `client/src/services/onboardingDraftService.ts`).
3. **AI Weekly Plan Generation & Editing:** Generate a 7-day structured workout plan (`POST /api/plans/generate`), inspect plan details, substitute individual exercises (`POST /api/plans/:planId/days/:dayIndex/exercises/:exerciseIndex/substitute`), regenerate a single day (`POST /api/plans/:planId/days/:dayIndex/regenerate`), and delete plans (`VERIFIED`: `client/src/pages/Planner.tsx`, `server/src/services/workoutPlan.service.ts`).
4. **Live Workout Session Logging:** Start a session for a specific plan day, track elapsed time with a live stopwatch, record reps per set or duration in seconds and exercise notes with optimistic auto-saving, mark exercises completed or skipped, and complete or abandon the session (`VERIFIED`: `client/src/pages/Workout.tsx`, `client/src/services/workoutLogService.ts`, `server/src/services/workoutLog.service.ts`).
5. **Workout History & Progress Analytics:** Review past workout logs in a modal detail view and inspect summary metrics, Planned vs. Actual duration line chart, Workout Frequency bar chart, Completion breakdown, and Exercise Performance table (`VERIFIED`: `client/src/pages/History.tsx`, `client/src/pages/Analytics.tsx`).
6. **Deterministic Adaptive Planning:** View adherence/trend/decision insights (`GET /api/adaptation/summary`) and generate an adaptive weekly plan (`POST /api/plans/generate-adaptive`) governed by deterministic rules (`VERIFIED`: `server/src/services/adaptation/`, `client/src/pages/Dashboard.tsx`).

## 5. Technology Stack

### Frontend (`client/package.json` — `VERIFIED`)
- **Runtime / UI:** React `^19.2.8`, React DOM `^19.2.8`, TypeScript `~6.0.2`
- **Build Tool:** Vite `^8.3.0`, `@vitejs/plugin-react` `^6.1.1`
- **Routing:** `react-router-dom` `^7.18.4`
- **Server State & Data Fetching:** `@tanstack/react-query` `^5.104.1`, `axios` `^1.20.0` (plus native `fetch` in `workoutLogService.ts`)
- **Validation:** `zod` `^4.6.5`
- **Charts:** `recharts` `^3.10.1`
- **Styling:** Tailwind CSS v4 (`tailwindcss` `^4.3.3`, `@tailwindcss/postcss` `^4.3.3`, `autoprefixer` `^10.6.1`)
- **Linting:** `oxlint` `^1.81.0`

### Backend (`server/package.json` — `VERIFIED`)
- **Runtime / Framework:** Node.js (20+ per `README.md`), Express `^5.2.1`, TypeScript `^7.0.2`
- **Database / ODM:** MongoDB via Mongoose `^9.10.4`
- **AI Integration:** `@google/generative-ai` `^0.24.1` (default model `gemini-1.5-flash` in `gemini.service.ts`; `gemini-3.8-flash` in `server/.env.example`)
- **Authentication & Security:** `jsonwebtoken` `^9.0.3`, `bcryptjs` `^3.0.3`, `cookie-parser` `^1.4.7`, `helmet` `^8.3.0`, `cors` `^2.8.6`, `express-rate-limit` `^8.7.0`
- **Validation & Env:** `zod` `^4.6.5`, `dotenv` `^18.0.5`
- **Dev Runner:** `ts-node-dev` `^2.0.0`

## 6. High-Level Architecture & Maturity

- **Architecture Style:** Classic decoupled client–server SPA + REST API (`VERIFIED`). The React SPA communicates over HTTPS/HTTP with `withCredentials: true` (cookie-based JWT) to an Express 5 layered backend (`Routes → Middleware → Controllers → Services → Mongoose Models → MongoDB`), with outbound calls to Google Gemini API for AI generation.
- **Current Project Maturity:** **Active Prototype / Late-Stage MVP** (`VERIFIED`). Core user flows are implemented end-to-end, including prompt-injection sanitization, Zod validation, optimistic workout logging, and deterministic adaptation rules. However, automated test execution is broken in `server/tsconfig.json` (`*.test.ts` excluded from `tsc` output), `getStreak()` is not wired into the analytics summary response, and several minor bugs/inconsistencies remain (detailed in `TECHNICAL_DEBT_AND_GAP_ANALYSIS.md`).

## 7. Major Dependencies & Integrations

| Integration / Dependency | Purpose | Location | Status |
| --- | --- | --- | --- |
| MongoDB Atlas / Local | Primary document persistence | `server/src/config/database.ts` | `VERIFIED` |
| Google Gemini API | Plan generation, day regeneration, exercise substitution | `server/src/services/gemini.service.ts` | `VERIFIED` |
| TanStack React Query | Client caching, optimistic updates, query invalidation | `client/src/App.tsx`, `client/src/services/*` | `VERIFIED` |
| Recharts | Line & bar charts on Analytics page | `client/src/pages/Analytics.tsx` | `VERIFIED` |
| Vercel | Client SPA hosting (rewrite rules present) | `client/vercel.json` | `PARTIALLY VERIFIED` |
| Render (or Node host) | API hosting documented in `README.md` | `README.md` | `PARTIALLY VERIFIED` |
