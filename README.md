# Krikbuzz Live

Production-oriented real-time cricket match centre, delivered in verified phases.

## Phase 1 status

This phase establishes the JavaScript workspace, secure Express API foundation, responsive React/Vite/Tailwind shell, environment validation, structured logging, and local MongoDB replica-set/Redis infrastructure. Match-domain features intentionally remain for later phases.

## Local setup

Requires Node.js 20.19+, npm 10+, and Docker with Compose.

```bash
npm install
docker compose up -d
npm run dev
```

The web app runs at `http://localhost:5173`; the API runs at `http://localhost:3000`. Copy `.env.example` to `.env` to override defaults. Never commit `.env`.

## Commands

```bash
npm run dev
npm test
npm run build
npm run lint
npm run format:check
```

## Current API contract

```text
GET /api/health -> {"status":"ok"}
```

Remaining endpoints will be introduced phase by phase with their persistence, concurrency, and integration tests.

## Architecture

```text
apps/web  React 19 + Vite + Tailwind CSS
   | /api (HTTP), /ws (future WebSocket)
apps/api  Express 5 + Zod + Pino
   +-- MongoDB replica set (future source of truth)
   +-- Redis (future Pub/Sub, BullMQ, rate limiting)
```

MongoDB and Redis are intentionally not connected during API startup in Phase 1. Dependency-aware readiness will arrive with persistence.

## Security baseline

- Helmet headers and disabled Express signature
- Explicit CORS origin and 32 KB JSON body limit
- Secret-field log redaction and validated environment configuration
- Generic internal errors, structured operational errors, and graceful shutdown

## Phase roadmap

1. Foundation and health contract — current
2. MongoDB match model, scoring engine, and looping demo simulator
3. Persist-before-publish deliveries, WebSockets, Redis fan-out, and replay
4. JWT authentication and atomic predictions/leaderboards
5. Distributed chat rate limiting and moderation
6. Async AI commentary and stored-data-only Q&A
7. Full match-centre UI and end-to-end/load hardening
