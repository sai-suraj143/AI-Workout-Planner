# System Architecture

## 1. High-Level System Architecture

AdaptiveFit follows a decoupled two-tier client–server architecture (`VERIFIED`):
- **Client Tier (`client/`):** A React 19 Single-Page Application (SPA) bundled with Vite 8 and styled with Tailwind CSS v4. It manages authentication state and server data via TanStack React Query, communicating with the backend over REST using Axios (`apiClient`) and native `fetch` (`workoutLogService.ts`) with cookie credentials included.
- **Server Tier (`server/`):** An Express 5 TypeScript API following a layered structure: `Routes → Auth/Validation Middleware → Controllers → Services → Mongoose Models`.
- **Persistence Tier:** MongoDB accessed via Mongoose 9 (`users`, `fitnessprofiles`, `workoutplans`, `workoutlogs` collections).
- **External AI Tier:** Google Generative AI SDK (`@google/generative-ai`) invoked exclusively by the server (`gemini.service.ts`).

```mermaid
flowchart LR
    User["User Browser"] --> SPA["React 19 SPA (Vite + Tailwind v4)"]
    SPA -->|"REST + HTTP-Only Cookie (Axios / Fetch)"| Express["Express 5 API Server"]
    Express -->|"Mongoose ODM"| Mongo[("MongoDB")]
    Express -->|"HTTPS JSON Prompt (@google/generative-ai)"| Gemini["Google Gemini API"]
```

---

## 2. Frontend Architecture

- **Entry Point (`client/src/main.tsx`):** Mounts `<App />` inside `StrictMode` and imports `index.css` (`VERIFIED`).
- **Router & Providers (`client/src/App.tsx`):** Wraps `<BrowserRouter>` in `<QueryClientProvider>` with a singleton `QueryClient` (`VERIFIED`).
- **Route Protection (`client/src/components/RequireAuth.tsx`):** Checks `useAuth()`; redirects unauthenticated users to `/login` (`VERIFIED`).
- **Shell Layout (`client/src/components/AuthLayout.tsx`):** Provides the responsive sidebar rail (desktop) and slide-over drawer (mobile), active route highlighting, and logout action for all authenticated routes (`/dashboard`, `/onboarding`, `/planner`, `/workout`, `/analytics`, `/history`) (`VERIFIED`).
- **Service & Hook Layer (`client/src/services/*.ts`):** Encapsulates API calls and TanStack Query hooks (`useQuery` / `useMutation`) per domain (`authService`, `profileService`, `planService`, `adaptationService`, `workoutLogService`, `analyticsService`, `onboardingDraftService`) (`VERIFIED`).

```mermaid
flowchart TD
    Main["main.tsx"] --> App["App.tsx (QueryClientProvider + BrowserRouter)"]
    App --> Public["Public Routes: /, /login, /register"]
    App --> Guard["RequireAuth.tsx"]
    Guard --> Shell["AuthLayout.tsx (Sidebar + Outlet)"]
    Shell --> Pages["Protected Pages: Dashboard, Onboarding, Planner, Workout, Analytics, History"]
    Pages --> Hooks["TanStack Query Hooks (client/src/services/*)"]
    Hooks --> ApiClient["Axios apiClient (client/src/api/client.ts)"]
    Hooks --> FetchAPI["Native fetch (workoutLogService.ts)"]
    ApiClient --> Backend["Express API (/api/*)"]
    FetchAPI --> Backend
```

---

## 3. Backend Architecture

- **Server Bootstrap (`server/src/server.ts`):** Loads `dotenv`, checks required env vars (logs warning if missing), configures `helmet`, `cors`, `express.json()`, `cookieParser`, global `express-rate-limit`, mounts 6 route modules under `/api/*`, defines `/api/health`, 404 handler, and global 500 error handler, then connects to MongoDB (`connectDB()`) and starts listening on `0.0.0.0:PORT` (`VERIFIED`).
- **Layered Request Flow (`VERIFIED`):**
  1. **Routes (`server/src/routes/*.ts`):** Attach `requireAuth`, route-specific rate limiters (`generatePlanLimiter`), or validation middleware (`validateStartWorkout`, `validateUpdateWorkout`).
  2. **Controllers (`server/src/controllers/*.ts`):** Extract `req.user._id`, parse request body/params with Zod schemas, delegate to services, and map domain errors (`PlanServiceError`, `WorkoutLogServiceError`, `ZodError`) to HTTP responses. *(Exception: `analyticsRoutes.ts` calls `analyticsService.ts` directly without a controller.)*
  3. **Services (`server/src/services/*.ts`):** Implement domain rules, in-flight concurrency guards, prompt assembly, Gemini calls, Zod validation of AI output, plan normalization, and Mongoose persistence.

```mermaid
flowchart TD
    Req["Incoming HTTP Request"] --> Sec["helmet -> cors -> express.json -> cookieParser -> global rateLimit"]
    Sec --> Router["Express Routers (/api/auth, /api/profile, /api/plans, /api/adaptation, /api/workouts, /api/analytics)"]
    Router --> AuthMW["requireAuth Middleware (JWT Cookie -> req.user)"]
    AuthMW --> Ctrl["Controllers (+ Zod Validation)"]
    Ctrl --> Svc["Domain Services (Auth, Profile, WorkoutPlan, WorkoutLog, Adaptation, Analytics)"]
    Svc --> Norm["planNormalizer / performanceAnalyzer / adaptation.rules"]
    Svc --> GeminiSvc["geminiService (@google/generative-ai)"]
    Svc --> Models["Mongoose Models (User, FitnessProfile, WorkoutPlan, WorkoutLog)"]
    Models --> DB[("MongoDB")]
```

---

## 4. Authentication Architecture

Authentication uses stateless JWTs signed with `HS256` (default `jsonwebtoken` algorithm) stored in an `httpOnly` cookie named `token` (`VERIFIED`: `server/src/controllers/authController.ts`, `server/src/services/authService.ts`, `server/src/middleware/authMiddleware.ts`).

```mermaid
sequenceDiagram
    actor User
    participant Client as React SPA
    participant API as Express AuthController
    participant AuthSvc as AuthService
    participant DB as MongoDB (User)

    User->>Client: Submit Login / Register form
    Client->>API: POST /api/auth/login (or /register) withCredentials: true
    API->>AuthSvc: validate Zod -> verify bcrypt / hash password
    AuthSvc->>DB: User.findOne / user.save()
    DB-->>AuthSvc: User document
    AuthSvc-->>API: user + JWT (7d expiry)
    API-->>Client: Set-Cookie: token=<jwt>; HttpOnly; SameSite=lax|none; Secure(prod) + 200/201 JSON

    Note over Client,API: Subsequent Protected Requests
    Client->>API: GET /api/auth/me (or /api/plans, etc.) + Cookie: token
    API->>AuthSvc: requireAuth -> verifyToken(token) -> getUserById(userId)
    AuthSvc->>DB: User.findById(userId).select('-passwordHash')
    DB-->>AuthSvc: User
    AuthSvc-->>API: Attach req.user
    API-->>Client: 200 JSON Response
```

---

## 5. Important Module Interactions (AI Plan & Adaptation Pipeline)

```mermaid
flowchart LR
    Profile["FitnessProfile (MongoDB)"] --> PlanSvc["WorkoutPlanService"]
    Logs["WorkoutLog[] (MongoDB)"] --> AdaptSvc["Adaptation Engine (performanceAnalyzer + adaptation.rules)"]
    AdaptSvc -->|"Decision + Adherence + Trend"| PlanSvc
    PlanSvc -->|"buildWorkoutPlanPrompt / buildAdaptiveWorkoutPlanPrompt"| PromptMod["workoutPlan.prompt.ts"]
    PromptMod -->|"Sanitized <profile_data> + JSON Spec"| Gemini["geminiService.generateJson()"]
    Gemini -->|"Raw JSON"| ZodVal["validateAiWorkoutPlan (Zod)"]
    ZodVal -->|"Valid"| Norm["normalizeWorkoutPlan()"]
    ZodVal -->|"Invalid (Attempt 1)"| Retry["Single Retry with validationIssues"]
    Retry --> Gemini
    Norm -->|"Normalized Plan"| MongoPlan["WorkoutPlan.save() (MongoDB)"]
```

---

## 6. Deployment Architecture

- **Client (`client/vercel.json` — `PARTIALLY VERIFIED`):** Configured for Vercel static SPA hosting with a catch-all rewrite `/(.*) -> /index.html`.
- **Server (`README.md` — `PARTIALLY VERIFIED`):** Documented for Render or any Node.js 20+ host (`npm install --include=dev && npm run build`, `npm start`). No `Dockerfile`, `docker-compose.yml`, or GitHub Actions CI/CD workflows exist in the repository (`VERIFIED`).
