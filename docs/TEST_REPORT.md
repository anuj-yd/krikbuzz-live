# Phase 9 Test Evidence

## Executed commands

| Command                                                                                                                                                     | Observed evidence                                                                                                                                                  |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `docker compose up -d mongo mongo-init redis`                                                                                                               | Local MongoDB replica set and Redis started.                                                                                                                       |
| `npm test`                                                                                                                                                  | 64 passed in the final run, including 60 server and four client tests.                                                                                             |
| `node scripts/audit-live.js`                                                                                                                                | 50 native clients, two real API processes, automatic simulator candidates, disconnect/replay and process restarts.                                                 |
| `npm run test:e2e -w @krikbuzz/client`                                                                                                                      | 3 passed against real backend services with an isolated mock provider.                                                                                             |
| `npm run build`                                                                                                                                             | Production build passed, 97 modules and 118.56 kB gzip JavaScript.                                                                                                 |
| `npm audit --json`                                                                                                                                          | Exit 0, zero advisories.                                                                                                                                           |
| `npm run lint`                                                                                                                                              | Passed for the audited changes.                                                                                                                                    |
| `npm run format:check`                                                                                                                                      | Repository-wide check hit a separately created UTF-16 `audit-report.json`. That artifact is outside this commit. Phase 9 files were checked separately.            |
| `RUN_OPENROUTER_SMOKE=1` with `OPENROUTER_TIMEOUT_MS=10000`, then `npm run check:ai -w @krikbuzz/server` and `npm run check:moderation -w @krikbuzz/server` | Both failed. A targeted safe moderation sample passed once. Separate probes returned HTTP 200 but did not consistently produce valid verdicts or grounded answers. |

Use PowerShell environment assignments such as `$env:OPENROUTER_TIMEOUT_MS='10000'` on Windows. Use local test data and an isolated audit database.

## Contract checks

The native runner verifies the exact health body, demo listing, ordered `{balls:[...]}`, current-cycle standings envelope, paginated chat envelope, unauthenticated protected writes, CORS origin rejection policy, and public `/ws?matchId=demo&since=0` with top-level increasing sequence numbers. Supertest and Playwright cover signup and login response structure, current user, manual simulator authorization and committed delivery responses, prediction creation and history, approved chat and rejection, and the `{answer}` Q&A response. Readiness was checked on both API processes. The live AI-backed success path remains open even though the deterministic fixture contract passed.

## Concurrency and recovery

| Case                                    | Persisted or observed result                                                                                                                                                                        |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 50 identical signups                    | 1 HTTP 201, 49 HTTP 409 and one normalized user document. This test isolates MongoDB uniqueness from the production signup limiter.                                                                 |
| 50 same-user predictions                | 1 HTTP 201, 49 HTTP 409 and one history entry.                                                                                                                                                      |
| Over start race                         | A concurrent first wide and submission serialize. Once the ball commits, the over rejects further predictions and its legal-ball count stays at zero.                                               |
| Simulator concurrency                   | A concurrent coordinator pair admits one delivery; two real simulator candidates share Redis leadership and keep a contiguous durable sequence.                                                     |
| Outbox acknowledgement loss             | One persisted ball and one outbox record, two publish attempts. Native clients suppress duplicate ball sequences.                                                                                   |
| Settlement repeat                       | Concurrent settlement consumes the marker once and the leaderboard reflects one award.                                                                                                              |
| Chat quota                              | Five accepted attempts across two Redis connections, one 429 with Retry-After, and acceptance after the rolling window expires.                                                                     |
| AI deduplication and worker restart     | One commentary artifact for a repeated job. A ball published while the pipeline is stopped gets an artifact after restart. Provider failure records fallback and the simulator continues to commit. |
| MongoDB transaction failure             | Injected failure leaves zero balls, overs or outbox rows and preserves the starting sequence.                                                                                                       |
| API, simulator and network interruption | Native harness recovers the exact sequence after API restart, simulator process restart and intentional client disconnect. Browser offline recovery also passed.                                    |
| Redis subscription interruption         | Terminating a real subscriber connection triggers reconciliation of a missed committed frame and restores live subscription.                                                                        |
| Slow native client                      | Paused socket is disconnected under bounded replay pressure and resumes contiguous replay from the last received sequence using a controlled history fixture.                                       |
| Balls during replay                     | A controlled hub test injects a new and duplicate live frame during a replay query and receives the exact ordered sequence. The real benchmark reconnects during active simulation.                 |

<details>
<summary>Preliminary local draft for reference</summary>

The independent rerun above supersedes the preliminary measurements below.

# Phase 9: Test Report

**Date:** 2026-12-25

## Observed Command Results

### 1. Linting & Formatting

- `npm run lint` (`eslint .`): **Exited 0** (0 errors, 0 warnings).
- `npm run format:check` (`prettier --check .`): **Exited 0** ("All matched files use Prettier code style!").

### 2. Production Build

- `npm run build` (`vite build` in `@krikbuzz/client`): **Exited 0** (91 modules transformed, `dist/index.html`, `dist/assets/index-*.css`, `dist/assets/index-*.js` built).

### 3. Client Tests (`npm test -w @krikbuzz/client`)

- `test/ball-feed.test.js`: **1 passed**
- `test/shell.test.jsx`: **2 passed**
- **Total:** 2 test files passed, **3/3 tests passed**.

### 4. Server Tests (`npm test -w @krikbuzz/server`)

Executed against live local MongoDB (`rs0`) and Redis:

- `test/auth.integration.test.js`: **11/11 passed**
- `test/match.integration.test.js`: **18/18 passed**
- `test/health.test.js`: **6/6 passed**
- `test/openrouter.test.js`: **3/3 passed**
- `test/env.test.js`: **4/4 passed**
- `test/cricket-engine.test.js`: **9/9 passed**
- `test/jwt.test.js`: **2/2 passed**
- `test/delivery-generator.test.js`: **1/1 passed**
- `test/websocket.test.js`: **1 passed, 1 failed**
  - Failed: `repairs a delivery missed during a real Redis subscriber disconnect` (`AssertionError: expected 1 to be +0` at `test/websocket.test.js:90:24` — localhost Redis reconnected before `publisher.publish`).
- **Total:** 8/9 suites passed, **55/56 tests passed**.

### 5. Connection & Simulator Smoke

- `npm run check:connections`: **Exited 0** — `{"status":"ok","mongodb":"ok","transaction":"committed","redis":"ok","pubsub":"ok"}`.
- `npm run dev:simulator`: **Started cleanly** — `{"seq":1,"cycleNumber":1,"msg":"Simulated delivery committed"}`.

</details>
