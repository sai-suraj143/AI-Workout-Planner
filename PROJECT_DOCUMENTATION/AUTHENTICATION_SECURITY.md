# Authentication & Security

## 1. Authentication Mechanism (`VERIFIED`)
- **Token Type:** Stateless JSON Web Token (`jsonwebtoken` `^9.0.3`), signed with `process.env.JWT_SECRET` and 7-day expiration (`expiresIn: '7d'`) (`server/src/services/authService.ts:53-60`).
- **Transport:** HTTP-only cookie named `token` set by `authController.ts` (`register`, `login`) and cleared by `logout`:
  - `httpOnly: true`
  - `secure: process.env.NODE_ENV === 'production'`
  - `sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax'`
  - `maxAge: 7 * 24 * 60 * 60 * 1000` (7 days)
- **Password Storage:** Hashed with `bcryptjs` (`^3.0.3`) using `bcrypt.genSalt(10)` (`authService.ts:19-20`). `UserSchema.methods.toJSON` deletes `passwordHash` before serialization (`User.ts:20-24`).

## 2. Authorization & Data Isolation (`VERIFIED`)
- **Middleware:** `requireAuth` (`server/src/middleware/authMiddleware.ts`) reads `req.cookies?.token`, calls `AuthService.verifyToken(token)`, fetches `AuthService.getUserById(userId)` (excluding `passwordHash`), and attaches `req.user`.
- **RBAC:** `NOT IMPLEMENTED` — single user role only.
- **Ownership Scoping:** All service queries scope by `userId` derived exclusively from `req.user._id` (never from request body or query parameters). `getPlanById` and `deletePlan` return `404` for both nonexistent and non-owned plans to prevent ID enumeration (`planController.ts:69-70`).

## 3. Input Validation (`VERIFIED`)
- **Backend:** Zod (`^4.6.5`) schemas validate auth (`authValidators.ts`), profile (`profileValidators.ts`), AI outputs + substitution/regeneration requests (`workoutPlanValidators.ts`), workout log actions (`workoutLogValidators.ts`), and analytics `range` query (`analyticsRoutes.ts`).
- **Frontend:** Client-side form validation in `Login.tsx`, `Register.tsx`, and Zod schemas in `client/src/validation/onboarding.ts`.

## 4. Network & API Protections (`VERIFIED`)
- **Security Headers:** `helmet()` (`^8.3.0`) enabled globally in `server/src/server.ts:44`.
- **CORS:** `cors()` (`^2.8.6`) configured with `credentials: true`, allowing origins from `CLIENT_URL` (comma-separated) plus `http://localhost:5173` and `http://localhost:5174`. Requests with no `Origin` header (e.g. curl/server-to-server) are allowed (`server.ts:25-39`).
- **Rate Limiting:** `express-rate-limit` (`^8.7.0`):
  - Global limiter: `100` requests per `15` minutes per IP (`server.ts:50-56`).
  - Plan generation limiter (`generatePlanLimiter` in `planRoutes.ts:18-28`): `10` requests per `15` minutes per IP on `/api/plans/generate` and `/api/plans/generate-adaptive`.
- **OAuth / File Uploads:** `NOT IMPLEMENTED` — no OAuth providers and no file upload endpoints exist.

## 5. AI Prompt Injection Defences (`VERIFIED`)
- `server/src/services/prompts/workoutPlan.prompt.ts` sanitizes all user-supplied profile strings (`cleanLine`, `cleanNotes`) by stripping control characters and `<` `>`, and wraps them inside `<profile_data>...</profile_data>` with explicit instructions treating the block as untrusted data.
- Gemini outputs are never trusted directly: they pass through `extractJsonObject()`, Zod `aiWorkoutPlanSchema`, and `normalizeWorkoutPlan()` (which overrides `goal` and `experienceLevel` from the user's saved profile).

## 6. Potential Security Concerns (`VERIFIED`)
1. **No CSRF token:** Cookie auth uses `SameSite=none` in production (for cross-origin Vercel + Render) without a CSRF token; state-changing endpoints rely on CORS origin checks (`HIGH` risk if cross-origin browser requests are forged via non-preflighted forms, though `express.json()` and `Content-Type: application/json` mitigate simple form posts).
2. **No per-endpoint brute-force limiter on `/api/auth/login` & `/register`:** They only share the global 100 req/15 min limiter (`MEDIUM`).
3. **`login` swallows unexpected errors:** `authController.ts:74-75` catches all non-Zod errors (including missing `JWT_SECRET` or DB failures) and returns `401 Invalid credentials` (`LOW`/`MEDIUM`).
4. **No `helmet` custom CSP or `trust proxy` setting:** Behind a reverse proxy like Render, `express-rate-limit` uses `req.ip` which may group all users under the proxy IP unless `app.set('trust proxy', 1)` is configured (`MEDIUM`).
5. **No `express.json({ limit })`:** Default body size limit (100kb in Express) is active, though explicit sizing is omitted.
6. **Substitution & Day Regeneration routes lack `generatePlanLimiter`:** `/substitute` and `/regenerate` call Gemini without the 10-per-15-min AI limiter (`MEDIUM`).
