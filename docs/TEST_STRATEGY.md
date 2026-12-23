# Krikbuzz Live Test Strategy

## Quality model

Tests prioritize scoring correctness, persistence ordering, reconnect completeness, prediction concurrency, distributed enforcement, and AI grounding. Each suite uses explicit seeds/clocks and asserts durable state, not only HTTP responses. Integration tests use a separate replica-set MongoDB database and isolated Redis key prefix; they never delete or mutate an existing non-test database.

## Test layers

| Layer                   | Tools                                          | Scope                                                             | Typical execution    |
| ----------------------- | ---------------------------------------------- | ----------------------------------------------------------------- | -------------------- |
| Unit                    | Vitest                                         | Pure scoring, buckets, validators, reducers, prompt/fact builders | Every change         |
| API contract            | Vitest + Supertest                             | Exact routes, bodies, auth, errors/statuses                       | Every change         |
| Mongo integration       | Vitest + replica set                           | Transactions, indexes, repositories, outbox, recovery             | CI and local Docker  |
| Redis/distributed       | Vitest + Redis + multiple processes            | Pub/Sub, rate limit, leases, BullMQ                               | CI integration stage |
| Component/accessibility | React Testing Library + jest-dom + axe adapter | UI states, keyboard and semantic behavior                         | Every change         |
| Browser E2E             | Playwright                                     | User journeys and real WebSockets                                 | CI browser stage     |
| Load/reliability        | Custom `ws` scripts                            | 50 clients, latency, reconnect, slow clients                      | Release gate         |

## Unit tests

### Cricket scoring

Use table-driven cases for dots, 1–6 batter runs, wide variants, no-ball plus batter runs, byes, leg byes, each supported wicket, invalid wicket combinations, strike changes, end-of-over changes, 10th wicket, 120th legal ball, successful chase, tie, and cycle rollover. Assert the next aggregate and immutable ball snapshot without database access.

Property-style loops should assert nonnegative totals, `total = batter + extras`, nondecreasing runs/legal balls, a maximum of 10 wickets, six legal balls per completed normal over, and monotonic match sequence.

### Predictions

Test bucket boundaries 0, 5, 6, 10, 11, high totals; exact/adjacent/non-adjacent scoring; completed short over settlement; abandoned-over voiding; and idempotent settlement.

### Frontend state

Test ordered insertion, duplicate suppression, gap state, replay-to-live transition, formatting of overs, reconnect cursor persistence, auth expiration, and accessible error/status messages.

## API contract tests

Maintain one suite per mandatory endpoint using Supertest. Assert method/path, authentication requirement, request validation, exact mandatory fields, status codes, and structured error envelope. Add snapshot-like schema assertions without freezing additive fields. The health test must assert exactly `{status:"ok"}`.

Security cases include oversized JSON, unknown fields, malformed ObjectIds/cursors, invalid JWT signatures, expired tokens, disabled user, non-admin simulation, duplicate email, generic login failure, and password/secret absence in responses and captured logs.

## MongoDB integration tests

Run MongoDB as a replica set because transactions are part of correctness. Before tests, create indexes and fail fast if the URI does not clearly identify a dedicated test database. Use unique database names per worker and drop only those verified names after execution.

Cover:

- Unique `{matchId, seq}` under concurrent allocation.
- Ball, score aggregate, and outbox atomic commit/rollback.
- Unique prediction tuple across concurrent connections.
- Over lock and prediction insert race in both orderings.
- Transaction retry on transient labels without double score/points.
- Cycle rollover with continued sequence and reusable over identity.
- Outbox lease reclaim, duplicate publish, and dead-letter transition.
- Settlement atomically updates Prediction and LeaderboardEntry.
- Index presence and query plans for replay/ranking paths.

## Prediction concurrency tests

Launch at least 50 simultaneous prediction requests for the same user/match/cycle/innings/over. Exactly one may return `201`; all others must be `409` and one row must exist. Repeat with distinct users racing against the first persisted ball. Any transaction ordered after the over lock must return `422`; none may remain pending without a corresponding unlocked state.

Run two API instances against the same MongoDB and Redis to prove correctness is not process-local.

## WebSocket replay tests

Use real `ws` clients and controlled outbox publication:

1. Persist sequences 1–10, connect with `since=5`, and assert 6–10 precede `ready`.
2. Persist 11 during the replay query/subscription boundary and assert 6–11 arrive contiguously.
3. Publish duplicate/out-of-order 12, 14, 13 and assert logical client order 12–14 without duplicates.
4. Disconnect after 14, persist 15–20, reconnect to another instance, and assert all missed balls before later live events.
5. Restart Redis/outbox/hub at each crash point and assert recovery from MongoDB.
6. Stop pong responses and assert heartbeat close.
7. Simulate a slow consumer and assert bounded memory plus retryable close, never silent loss.

## 50-client latency test

The custom load runner opens at least 50 WebSockets, distributed across two API instances. It records the Ball durable `createdAt` or a post-commit timestamp and local receipt time per `(client, seq)`. Synchronize clocks when hosts differ.

Release assertions over a sustained sample:

- Every client receives every sampled sequence.
- Each client's observed sequences are strictly increasing after deduplication.
- p50, p95, p99, and maximum commit-to-receipt are reported from actual measurements.
- Mandatory pass criterion: every receipt is within one second under the specified healthy 50-client test.
- Reconnect subset has zero unrepaired gaps.

Do not claim this requirement from a mocked test or extrapolated result.

## Two-instance Redis tests

Start API A and B with separate ports and one Redis/MongoDB. Connect clients to both. Publish through the outbox and assert both groups receive the ball. Apply five chat attempts split between A and B, then assert the sixth is `429`. Kill A and verify B continues. Restart A and verify replay plus resubscription. Exercise duplicate relay publication to confirm idempotency.

## AI grounding tests

Use a fake OpenRouter adapter with recorded requests; CI does not require a real key. Fixtures include known scorecards and questions with exact answers. Assert:

- Every numeric claim appears in the fact packet or is deterministically computed from it.
- Citations belong to the requested match/cycle and support the answer.
- Unanswerable and unrelated questions yield the stored-data limitation.
- Prompt-injection strings cannot change system rules, expose prompts, or invent values.
- Invalid JSON/schema output retries only within policy then falls back.
- Provider timeouts and 429/5xx respect deadlines/backoff.
- Commentary latency does not delay Ball commit or WebSocket publication.
- Moderation rejects configured abusive fixtures with 422 and fails closed on outage.
- Stable job IDs prevent duplicate Commentary/InningsSummary records.

## Frontend accessibility tests

React Testing Library checks landmark/heading structure, semantic score tables, form labels, validation association, focus management, keyboard operation, and ARIA live announcements that do not reread the full page every ball. Automated accessibility scanning runs on core components.

Playwright tests at 320, 768, and 1440 pixel widths cover signup/login, viewing the demo, reconnect indication, prediction submission/lock, leaderboard navigation, chat moderation/rate-limit feedback, and Q&A. Include keyboard-only journeys, visible focus, color-contrast review, zoom to 200%, reduced-motion behavior, and no horizontal page overflow.

## Test data and isolation

- Use factories with named deterministic players and seeded random simulation.
- Inject clocks, random generators, provider adapters, and lease clients.
- Give every test run a unique match public ID except contract tests explicitly covering `demo`.
- Prefix Redis keys with a run ID and delete only that verified prefix.
- Set `NODE_ENV=test`; refuse startup if the configured database lacks an approved test-name suffix.
- Never use production credentials, OpenRouter keys, or user data in tests.

## CI stages and evidence

1. Format, lint, unit, component, and API contract tests.
2. Production client build.
3. Docker integration environment with index migration and Mongo/Redis tests.
4. Playwright E2E.
5. Two-instance and 50-client release tests.
6. Dependency audit and image/config validation.

Each phase report records exact commands, test counts, failures, durations, and blockers. Flaky tests are failures until root-caused; retries may gather evidence but do not turn an unexplained failure into a pass.
