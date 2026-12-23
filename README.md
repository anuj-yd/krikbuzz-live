# Krikbuzz Live

Production-oriented real-time cricket match centre, delivered in verified phases.

## Phase 1 status

This phase establishes the `client` and `server` npm workspaces, secure Express API foundation, responsive React/Vite/Tailwind shell, validated environment, MongoDB replica-set and Redis clients, BullMQ connection configuration, structured logging, request IDs, readiness checks, and local infrastructure. Authentication and match-domain behavior intentionally remain for later phases.

## Local setup

Requires Node.js 20.19+, npm 10+, and Docker with Compose.

```bash
npm install
npm run infra:up
npm run check:connections
npm run seed:admin -w @krikbuzz/server
npm run dev
```

The client runs at `http://localhost:5173`; the API runs at `http://localhost:4000`. Copy `.env.example` to `.env` to override defaults. Never commit `.env`.

The single-node replica set advertises `localhost:27017` so host processes use `mongodb://localhost:27017/krikbuzz?replicaSet=rs0`. A process inside the Compose network uses `mongodb://mongo:27017/krikbuzz?replicaSet=rs0&directConnection=true`; direct connection avoids resolving the host-only advertised name while retaining transaction support.

## Commands

```bash
npm run dev
npm test
npm run build
npm run lint
npm run format:check
npm run check:connections
```

## Current API contract

```text
GET /api/health -> {"status":"ok"}
```

Remaining endpoints will be introduced phase by phase with their persistence, concurrency, and integration tests.

## Architecture

```text
client    React 19 + Vite + Tailwind CSS + React Router
   | /api (HTTP), /ws (future WebSocket)
server    Express 5 + Mongoose + Redis + BullMQ + Zod + Pino
   +-- MongoDB replica set
   +-- Redis
```

`GET /api/health` is process liveness and returns exactly `{"status":"ok"}`. `GET /api/ready` verifies MongoDB and Redis and returns 503 while either is unavailable.

Authentication endpoints are `POST /api/auth/signup`, `POST /api/auth/login`, and `GET /api/auth/me`. Set `JWT_SECRET` to at least 32 random characters before starting the API. To create or rotate an administrator, set `ADMIN_NAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` in the environment and run `npm run seed:admin -w @krikbuzz/server`. The seed command refuses to promote an existing fan account.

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
