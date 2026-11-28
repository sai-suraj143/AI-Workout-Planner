# AI Workout Planner (AdaptiveFit)

AdaptiveFit is a full-stack workout planner with personalized plans, workout
logging, progress analytics, and adaptive recommendations. The web client is
built with React, TypeScript, and Vite; the API uses Express, TypeScript, and
MongoDB/Mongoose, with Gemini for plan generation.

## Project structure

```text
.
├── client/
│   ├── public/                 # Static public assets
│   └── src/
│       ├── api/                # HTTP client
│       ├── components/         # Shared, onboarding, and planner UI
│       ├── pages/              # Route-level screens
│       ├── services/           # Client-side API/domain services
│       ├── types/
│       └── validation/
└── server/
    └── src/
        ├── config/
        ├── controllers/
        ├── middleware/
        ├── models/
        ├── routes/
        ├── services/
        │   ├── adaptation/
        │   └── prompts/
        ├── validators/
        └── @types/
```

## Prerequisites

- Node.js 20 or newer and npm
- MongoDB connection string (local MongoDB or Atlas)
- Gemini API key for workout plan generation

## Configure environment

Create local environment files from the examples:

```bash
[ -f server/.env ] || cp server/.env.example server/.env
[ -f client/.env ] || cp client/.env.example client/.env
```

Set `MONGODB_URI`, `JWT_SECRET`, and `GEMINI_API_KEY` in `server/.env`.
The backend example uses port `5000`; the client API URL defaults to
`http://localhost:5000/api`. Keep real credentials out of version control.

## Install dependencies

```bash
cd client && npm ci
cd ../server && npm ci
```

## Run locally

Start the API in one terminal:

```bash
cd server
npm run dev
```

Start the client in another terminal:

```bash
cd client
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). The API health check is
available at `http://localhost:5000/api/health`.

## Build, lint, and test

```bash
cd client && npm run build && npm run lint
cd ../server && npm run build
```

The server defines `npm test`, but currently discovers zero compiled tests:
its TypeScript configuration excludes `*.test.ts` files from the build.

## Deployment

- **Client:** deploy the `client/` directory to Vercel and set `VITE_API_URL`
  to the deployed API URL.
- **API:** deploy the `server/` directory to a Node.js host such as Render.
  Build with `npm install --include=dev && npm run build`, then start with
  `npm start`.
- Configure production MongoDB, JWT, Gemini, and client-origin environment
  variables on the API host. Gemini credentials belong on the server only.
