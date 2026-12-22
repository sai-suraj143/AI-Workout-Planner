# Deployment & Configuration

## 1. Local Development Setup (`VERIFIED`: `README.md`, `client/package.json`, `server/package.json`)
- **Prerequisites:** Node.js 20+, npm, MongoDB instance (local or Atlas), Google Gemini API key.
- **Install dependencies:**
  - `cd client && npm ci`
  - `cd server && npm ci`
- **Run locally:**
  - Backend: `cd server && npm run dev` (runs `tsc && node dist/server.js`, default port `5000`)
  - Frontend: `cd client && npm run dev` (Vite dev server on `http://localhost:5173`)

## 2. Build, Lint & Test Commands (`VERIFIED`)
- **Client Build:** `cd client && npm run build` (`tsc -b && vite build`)
- **Client Lint:** `cd client && npm run lint` (`oxlint`)
- **Client Preview:** `cd client && npm run preview` (port `4173`)
- **Server Build:** `cd server && npm run build` (`tsc`)
- **Server Start:** `cd server && npm start` (`node dist/server.js`)
- **Server Test:** `cd server && npm test` (`npm run build && node --test dist/**/*.test.js`) — **currently discovers 0 tests** because `server/tsconfig.json` excludes `src/**/*.test.ts` (`VERIFIED`).

## 3. Environment Variables (Names & Purposes Only — `VERIFIED`)

### Server (`server/.env.example`)
| Variable | Purpose | Required |
| --- | --- | --- |
| `NODE_ENV` | Controls cookie `secure`/`sameSite` flags and `/api/health` output | Recommended |
| `PORT` | HTTP port bound by Express (defaults to `5000`) | Optional (default `5000`) |
| `MONGODB_URI` | MongoDB connection string for Mongoose | **Required** (throws on startup if unset) |
| `JWT_SECRET` | Secret key for signing and verifying JWT auth cookies | **Required** (throws in `AuthService`) |
| `GEMINI_API_KEY` | Google Gemini API key for `@google/generative-ai` | **Required for AI features** |
| `GEMINI_MODEL` | Gemini model ID (example: `gemini-3.8-flash`; code fallback: `gemini-1.5-flash`) | Optional |
| `CLIENT_URL` | Comma-separated allowed CORS origins (defaults to `http://localhost:5173`) | Recommended in prod |

### Client (`client/.env.example`)
| Variable | Purpose | Required |
| --- | --- | --- |
| `VITE_API_URL` | Base URL for backend API requests (example: `http://localhost:5000/api`) | **Required** (throws on module load if unset) |

## 4. Deployment & Infrastructure (`PARTIALLY VERIFIED`)
- **Client Hosting:** `client/vercel.json` configures Vercel SPA routing (`/(.*) -> /index.html`).
- **Server Hosting:** `README.md` documents deploying `server/` to Render (`npm install --include=dev && npm run build`, `npm start`).
- **Docker / CI/CD:** `NOT IMPLEMENTED` — no `Dockerfile`, `docker-compose.yml`, or `.github/workflows/` files exist in the repository.

## 5. Known Deployment Issues (`VERIFIED`)
1. **Cross-Origin Cookies:** Production uses `sameSite: 'none', secure: true` (`authController.ts:10-14`), requiring HTTPS on both Vercel and Render; browsers blocking third-party cookies may reject cross-site cookies unless served under a shared parent domain or proxy.
2. **Reverse Proxy IP Rate Limiting:** `server/src/server.ts` does not call `app.set('trust proxy', 1)`, so `express-rate-limit` behind Render/reverse proxies may rate-limit all users under one proxy IP.
3. **Process-Local Concurrency Guards:** `inFlightGenerations` (`workoutPlan.service.ts`) is an in-memory `Set`, which does not coordinate across multiple server instances.
