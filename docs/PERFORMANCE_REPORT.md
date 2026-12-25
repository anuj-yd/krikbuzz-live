# Phase 9 Performance Evidence

## Native two-instance run

Run `node scripts/audit-live.js` from the repository root with MongoDB and Redis running. The script starts two API processes on ports 4420 and 4421 and two competing automatic simulator processes. MongoDB uses an audit-only database. Use `AUDIT_MONGO_URI` to choose another dedicated `krikbuzz_audit_*_test` database.

The first fresh run committed 9 balls and received all 450 expected deliveries across 50 native WebSocket clients. Missing, duplicate, and out-of-order counts were all zero. It recorded 405 continuously connected samples. The p50 was 31 ms, p95 was 72 ms, p99 was 73 ms, and the maximum was 73 ms. Zero connected samples exceeded 1,000 ms. Thirty-five catch-up deliveries exceeded one second while the affected client was disconnected or re-establishing its connection. Replay completed for every client. A client receipt is timestamped inside its message handler, relative to MongoDB Ball creation time, which precedes transaction commit and slightly overstates the connected-path latency.

First-run inter-ball gaps in milliseconds were 3022, 2964, 3018, 2999, 3012, 3005, 12512, and 2993. The 12512 ms gap followed an intentional simulator process restart and lease recovery. The normal gaps above 3000 ms fail a strict cadence requirement.

The final rerun again recorded 9 committed balls and 450/450 deliveries, with zero missing, duplicate, or out-of-order deliveries. Across 380 continuously connected samples, p50 was 34 ms, p95 and p99 were 51 ms, and maximum was 51 ms. Zero connected deliveries exceeded 1,000 ms. Sixty reconnect catch-ups exceeded one second from persistence. Inter-ball gaps were 3030, 2999, 3001, 3019, 2976, 2988, 12300, and 2987 ms. The restart accounts for the 12300 ms interruption.

## Query and resource review

- The actual replay scan returned nine rows with nine keys and nine documents examined. The `{matchId,seq}` index supports order and cursor filtering. The WebSocket path batches replay reads. The required REST history endpoint returns every ball after its cursor and can consume more memory with very old cursors.
- The standings predicate and chat-pagination explain queries examined zero rows in the empty benchmark cycle. This confirms neither a production-cardinality bottleneck nor a production query latency budget. Ranking aggregates settled predictions and sorts the groups. Chat pagination limits the result before author lookup.
- Redis subscribes once per hub over wildcard match channels. Each hub fans out locally with work proportional to its listeners in the room. The implementation caps each hub at 2,000 sockets, buffers to 256 room events, and applies per-socket backpressure.
- BullMQ runs commentary independently with bounded concurrency and a configured starts-per-minute limit. Old published events can generate backlog when AI is enabled. Queue depth and processing latency are logged. A sustained backlog/cost test against live OpenRouter was not run.
- The React feed retains 20 balls and bounds pending commentary. Match snapshots and recent chat are refetched on relevant events. Playwright verified desktop and mobile layout and recovery. A production browser/Node heap soak was not run.

<details>
<summary>Preliminary local draft for reference</summary>

The independent rerun above supersedes the preliminary measurements below.

# Phase 9: Performance Report

**Date:** 2026-12-25

## 1. WebSocket Load & Latency Verification

- **Script:** `scripts/load-ws.js` (50 concurrent WebSocket clients across 2 API instances, reconnect replay, and p50/p95/p99/max latency).
- **Status:** **BLOCKED** — Requires two live API instances (`LOAD_API_URLS=http://localhost:4000,http://localhost:4001`) and `LOAD_ADMIN_TOKEN`.
- **Remediation to Execute:**
  1. Start two API instances on ports `4000` and `4001` pointing to the same MongoDB `rs0` and Redis.
  2. Obtain an admin JWT via `POST /api/auth/login`.
  3. Run: `LOAD_ADMIN_TOKEN=<token> node scripts/load-ws.js`.

## 2. Architecture & Bottleneck Review

- **MongoDB Indexes & Queries:** `Ball` queries use `matchId` + `seq` cursor (`$gt: since`) for bounded replay; `Prediction` enforces uniqueness via compound index on `(matchId, cycleId, over, userId)`.
- **Redis Pub/Sub & Rate Limiting:** Cross-instance fan-out uses Redis pub/sub (`krikbuzz:balls:<matchId>`); chat rate limiting uses a distributed 5-attempt rolling window in Redis.
- **AI Queue Isolation:** BullMQ (`server/src/queues/connection.js`, `server/src/services/ai-jobs.js`) decouples commentary generation from the synchronous ball-commit and WebSocket broadcast path.
- **Frontend Rendering:** `BallFeed` caps displayed items (`balls.slice(0, 6)` in the live card, `slice(-20)` in state) to prevent unbounded DOM growth during long-running simulations.

</details>
