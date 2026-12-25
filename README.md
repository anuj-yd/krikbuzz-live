# Krikbuzz Live

Krikbuzz Live is a responsive cricket match centre powered by a continuously simulated, fictional T20 fixture. Fans can follow the score and ball feed, submit over predictions, chat, and ask questions grounded in recorded match data.

**Live demo URL: BLOCKED.** No public deployment URL has been supplied or verified. See the [deployment guide](docs/DEPLOYMENT.md) and [submission checklist](docs/SUBMISSION.md).

![Krikbuzz Live match centre in desktop dark mode](docs/screenshots/match-desktop.png)

[Mobile match centre screenshot](docs/screenshots/match-mobile.png). Captured from the actual app in local browser verification with simulated match data.

## Features

- Live scoreboard, batting and bowling cards, recent deliveries, and sequential WebSocket replay.
- JWT accounts, atomic predictions, cycle-scoped leaderboards, and admin simulator controls.
- Redis rate-limited, moderated chat and grounded Ask the Match.
- Asynchronous commentary and innings highlights with deterministic fallbacks.
- Responsive light and dark themes with optional PWA shell caching.

## Architecture

```mermaid
flowchart LR
    Fan[Browser] --> UI[Vercel React SPA]
    Fan -->|HTTPS and WSS| Edge[Caddy on always-on VM]
    Edge --> API[Express API and native ws]
    Sim[Simulator process] -->|Fenced transaction| Mongo[(MongoDB replica set)]
    API --> Mongo
    API <-->|Pub/Sub and quotas| Redis[(Managed Redis)]
    Worker[Dedicated BullMQ AI worker] <--> Redis
    Worker <--> Mongo
    Worker --> AI[OpenRouter]
    API --> AI
```

MongoDB stores authoritative scores, balls, predictions and outbox events. Redis distributes live events and carries BullMQ jobs. The API can run multiple instances against shared state. The simulator and AI worker have independent process entry points.

**Stack** React 19, Vite, Tailwind CSS, React Router, TanStack Query, Zustand, Node.js, Express 5, native `ws`, MongoDB/Mongoose, Redis, BullMQ, Zod, Pino, bcrypt and JWT. Vitest, Supertest and Playwright exercise the application.

## Local setup

Use Node.js 24, npm and Docker Compose. Copy `server/.env.example` to `server/.env` and `client/.env.example` to `client/.env`. Set a development `JWT_SECRET` of at least 32 characters and keep real credentials in untracked files.

```sh
npm ci
npm run infra:up
npm run dev
```

Open `http://localhost:5173`. The API listens on `http://localhost:4000/api` and the WebSocket endpoint is `ws://localhost:4000/ws`. Compose runs a MongoDB replica set and Redis. A host process can use `mongodb://localhost:27017/krikbuzz?replicaSet=rs0`. A process inside the Compose network can use `mongodb://mongo:27017/krikbuzz?replicaSet=rs0&directConnection=true` for this single-node local topology. `npm run infra:down` stops the local infrastructure.

## Environment and Docker

| Setting                                                                                                    | Purpose                                                        |
| ---------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `MONGODB_URI`, `MONGODB_TEST_URI`, `REDIS_URL`                                                             | Durable app data, isolated integration DB, and Redis transport |
| `JWT_SECRET`, `JWT_EXPIRES_IN`, `CLIENT_URL`                                                               | JWT signing, lifetime, and exact browser origin                |
| `OPENROUTER_API_KEY`, `OPENROUTER_COMMENTARY_MODEL`, `OPENROUTER_ASK_MODEL`, `OPENROUTER_MODERATION_MODEL` | Server-side provider access and configured models              |
| `OPENROUTER_TIMEOUT_MS`, `OPENROUTER_RETRIES`, `OPENROUTER_MAX_OUTPUT_TOKENS`                              | Provider budgets                                               |
| `AI_ENABLED`, `AI_WORKER_EMBEDDED`, `AI_JOBS_PER_MINUTE`                                                   | AI workflow enablement, worker topology, and queue budget      |
| `SIMULATOR_ENABLED`, `SIMULATOR_INTERVAL_MS`, `SIMULATOR_SEED`                                             | Simulator runtime and reproducibility                          |
| `VITE_API_URL`, `VITE_WS_URL`                                                                              | Public browser endpoints, never credentials                    |

The production Compose profile builds `server/Dockerfile` and runs three Node processes behind Caddy. `client/Dockerfile` builds an optional static container. The intended public frontend uses Vercel. Use [production environment and deployment instructions](docs/DEPLOYMENT.md) for managed TLS connections, domain setup, admin seeding, and live verification.

## Protocols and scoring

The [API contract](docs/API_CONTRACT.md) covers liveness, readiness, signup/login/profile, public matches and ball history, prediction creation/history, leaderboard, chat history/submission, Ask, and admin simulation. Guarded endpoints accept a Bearer JWT.

Connect to `/ws?matchId=demo&since=<last-contiguous-seq>`. Ball frames include integer `seq` and the committed score. After replay, the hub sends `replay_complete`. Chat, leaderboard and AI events leave the ball cursor unchanged. Reconnect with the last contiguous sequence. Ball events persist before publication and MongoDB repairs gaps.

The simulator counts overs in integer legal balls. Wides and no-balls count toward the score and sequence but do not consume a legal delivery. It completes innings, chases and cycles using the [simplified T20 rules](docs/CRICKET_RULES.md). Prediction overs are one-based. The first delivery attempt locks the over. Exact, adjacent and distant buckets earn 10, 3 and 0 points, respectively. Over totals include extras. A short, innings-ending over and unstarted predicted overs are void.

The backend computes AI facts from stored data under a consistent snapshot. It accepts only grounded candidates for answers and AI enrichment. Provider failure leaves deterministic commentary or Q&A available. Chat fails closed when moderation cannot be verified.

## Testing and measured performance

```sh
npm test
npm run test:e2e -w @krikbuzz/client
npm run lint
npm run format:check
npm run build
npm run check:connections
node scripts/audit-live.js
```

The [Phase 9 local audit](docs/PERFORMANCE_REPORT.md) measured 50 native clients on two API instances. The final sample delivered **450/450** balls with zero missing, duplicate or out-of-order deliveries. Of those, 380 continuously connected samples measured **34 ms p50, 51 ms p95, 51 ms p99, and 51 ms maximum**. Reconnect deliveries were verified separately. The audit recorded normal inter-ball gaps up to 3,030 ms, so the strict 3,000 ms deadline remains open. These measurements describe local infrastructure. Use `npm run verify:remote` after deployment.

## Scaling and release limits

Scale API hubs horizontally, place Redis and MongoDB near the backend, and monitor socket memory, egress, replay query rates, outbox lag and worker backlog. At large volumes, prefer match-affine routing and batch or cache shared catch-up ranges. A 100,000-fan workload has not been validated. A wildcard Redis subscription and individual hub replay scans deserve measurement before increasing scale.

The production deployment and live OpenRouter behavior require follow-up verification. Simplified cricket rules, strict AI response validation, and finite replay and fan-out budgets are documented in the [requirements matrix](docs/REQUIREMENTS_MATRIX.md). The production profile excludes experimental push delivery. See [the walkthrough](docs/WALKTHROUGH.md) for the five-minute demo and [the submission report](docs/SUBMISSION.md) for release status.
