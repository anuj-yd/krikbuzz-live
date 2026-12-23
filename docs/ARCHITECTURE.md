# Krikbuzz Live System Architecture

## Purpose and decisions

Krikbuzz Live is designed as a modular monolith with three independently runnable Node.js processes: an HTTP/WebSocket API, a demo match simulator, and an AI worker. MongoDB is the source of truth. Redis provides ephemeral coordination, Pub/Sub fan-out, distributed rate limiting, BullMQ transport, and leader-election leases. The transactional outbox bridges durable MongoDB writes to Redis without making Redis authoritative.

This Phase 0 document describes the target repository. The inspected repository currently uses `apps/web` and `apps/api`; a later implementation phase may migrate them to `client` and `server`. No files are moved in Phase 0.

## System context

```mermaid
flowchart TB
  Mobile[Mobile browser] --> Edge[Reverse proxy]
  Desktop[Desktop browser] --> Edge
  Load[50 plus concurrent clients] --> Edge
  Edge --> API1[API and WebSocket instance A]
  Edge --> API2[API and WebSocket instance B]
  API1 --> Mongo[(MongoDB replica set)]
  API2 --> Mongo
  API1 <--> Redis[(Redis)]
  API2 <--> Redis
  Simulator[Simulator process] --> Mongo
  Simulator <--> Redis
  AI[AI worker process] --> Mongo
  AI <--> Redis
  AI --> OpenRouter[OpenRouter]
```

## Target repository architecture

```text
krikbuzz-live/
├── client/
│   ├── src/
│   │   ├── app/                 routing, providers, error boundaries
│   │   ├── components/          reusable accessible UI
│   │   ├── features/
│   │   │   ├── auth/
│   │   │   ├── matches/
│   │   │   ├── live-score/
│   │   │   ├── predictions/
│   │   │   ├── leaderboard/
│   │   │   ├── chat/
│   │   │   └── ask/
│   │   ├── hooks/               WebSocket and shared hooks
│   │   ├── lib/                 API client, validation, formatting
│   │   ├── stores/              Zustand connection and UI state
│   │   └── test/
│   └── package.json
├── server/
│   ├── src/
│   │   ├── processes/           api.js, simulator.js, ai-worker.js
│   │   ├── config/              environment and logger
│   │   ├── modules/
│   │   │   ├── auth/
│   │   │   ├── matches/
│   │   │   ├── scoring/
│   │   │   ├── realtime/
│   │   │   ├── predictions/
│   │   │   ├── leaderboard/
│   │   │   ├── chat/
│   │   │   └── ai/
│   │   ├── infrastructure/      Mongo, Redis, BullMQ, outbox
│   │   ├── middleware/          auth, roles, validation, errors
│   │   └── shared/              errors, IDs, clocks, utilities
│   ├── test/                    unit, integration, contract, load
│   └── package.json
├── docs/                        architecture and contracts
├── scripts/                     replica-set init, seed, load tests
├── docker-compose.yml
├── package.json                 npm workspaces: client, server
├── README.md
└── .gitignore
```

The root should use npm workspaces `client` and `server`. Each feature module owns its route, controller, service, repository, Mongoose models, Zod validators, and tests. Controllers translate HTTP only; domain services own scoring, locking, and settlement. Repositories encapsulate persistence and session handling.

## Runtime processes

| Process      | Entry point                                  | Responsibilities                                                                       | Scaling model                                         |
| ------------ | -------------------------------------------- | -------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| API          | `server/src/processes/api.js`                | REST, JWT enforcement, WebSocket upgrades, replay, local client registry               | Horizontally scalable; stateless except sockets       |
| Simulator    | `server/src/processes/simulator.js`          | Leader election, fenced delivery generation, scoring transaction, match-cycle rollover | Multiple candidates, one fenced leader per demo match |
| AI worker    | `server/src/processes/ai-worker.js`          | BullMQ commentary, moderation, summaries; OpenRouter calls                             | Horizontally scalable with idempotent jobs            |
| Outbox relay | Hosted by simulator/API or dedicated command | Claim and publish pending outbox events                                                | Multiple workers with leases and idempotent publish   |

The modular monolith shares domain packages and one deployment repository. Processes can be deployed separately without introducing network calls between domain modules.

## Component boundaries

```mermaid
flowchart LR
  Routes --> Controllers --> Services --> Repositories --> Mongo[(MongoDB)]
  Services --> Outbox[Outbox writer]
  Outbox --> Mongo
  Relay[Outbox relay] --> Mongo
  Relay --> PubSub[Redis Pub/Sub]
  Relay --> Queues[BullMQ]
  PubSub --> Hubs[WebSocket hubs]
  Queues --> AIWorker[AI worker]
```

Core invariants are enforced below the controller layer:

- A ball and its score snapshot are committed before any live event is published.
- `Match.nextSeq` is incremented atomically inside the same transaction as the ball and outbox event.
- MongoDB uniquely enforces ball sequence and prediction identity.
- A cycle is immutable after completion; the demo loop creates a new `MatchCycle` while the match-level sequence continues.
- AI failures cannot roll back or delay delivery persistence.

## Deployment and configuration

Docker Compose must run a MongoDB replica set, Redis, API, simulator, AI worker, and client development service. Production secrets enter through the environment or a secrets manager and are never logged. The API has separate liveness (`/api/health`) and future readiness checks. Shutdown order stops new requests, closes WebSocket upgrades, drains in-flight requests/jobs, releases renewable leases, then closes database clients.

## Security model

- Passwords use bcrypt with a configurable cost and never leave the authentication service.
- JWTs are short lived, signed with a minimum 256-bit secret, and carry `sub`, `role`, `iat`, and `exp` only.
- Server middleware authenticates protected routes; role middleware enforces admin simulation independently of the UI.
- Zod validates every external payload, path parameter, and query parameter.
- CORS uses an allowlist; Helmet, request limits, log redaction, and generic 500 responses are mandatory.
- Chat and AI inputs are length bounded, normalized, and treated as untrusted data.
- MongoDB credentials, JWT secrets, and OpenRouter keys remain server-side.

## Architectural decisions

| Decision                 | Rationale                                                            | Consequence                                                        |
| ------------------------ | -------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Modular monolith         | Shared invariants and transactions matter more than service autonomy | Clear module boundaries and process entry points are required      |
| MongoDB authority        | Replay and score recovery require durable ordered history            | Redis loss must not lose match data                                |
| Transactional outbox     | Prevents commit/publish dual-write loss                              | Relay latency is monitored and events are idempotent               |
| Native `ws`              | Mandatory contract and small protocol surface                        | Heartbeats, buffering, and backpressure are implemented explicitly |
| Global match sequence    | Simple replay cursor across innings and cycles                       | Sequence never resets when the demo loops                          |
| Cycle-scoped predictions | Prevents old-loop collisions                                         | Every prediction and settlement carries `cycleId`                  |

## Observability

Pino logs include request/job IDs, match ID, cycle ID, sequence, process name, and latency while redacting secrets and message content where appropriate. Metrics should cover ball commit-to-send latency, replay gaps, WebSocket queue size, outbox lag, simulator lease changes, job retries, AI latency/token use, rate-limit rejects, and prediction settlement counts. Alerts should fire on no demo ball for more than six seconds, outbox lag over three seconds, duplicate-key spikes, and elevated WebSocket disconnects.
