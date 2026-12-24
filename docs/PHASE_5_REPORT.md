# Phase 5 Predictions and Leaderboard

The prediction API uses one-based over numbers. At the start of an innings or between overs, the next eligible over is the upcoming over. During an over, the next eligible over is the following one, if it exists. A wide or no-ball counts as the first attempt and closes predictions for that over. Submit the current innings and optionally submit `expectedCycleId` so a stale form receives HTTP 409 after rollover.

The authenticated user ID comes from the Bearer token and current user record. The server derives the cycle from Match. Strict validation rejects a body that contains a user ID. The unique index covers user, match, cycle, innings and one-based over. Submission increments a revision on the same Match document written by every delivery and cycle rollover. MongoDB retries a conflicting transaction against a new snapshot. A duplicate or closed window returns HTTP 409.

Every over with six legal balls settles using its team runs, including extras. An exact bucket earns 10 points, an adjacent bucket earns 3, and the other bucket earns 0. An innings-ending over with fewer than six legal balls is void. Any prediction for an unstarted over in the same innings is also void. Void predictions count in history and are excluded from the leaderboard.

The delivery transaction marks an over for background settlement. A worker transaction consumes that marker, settles pending predictions, and creates an outbox event. Repeating settlement does not award points again. Leaderboard aggregation reads only settled predictions and ranks by points descending, correct predictions descending, then user ID ascending. The default is the active cycle, with `?cycleId=` available for historical cycles.

Public `GET /api/matches/:id/leaderboard` returns `{cycleId, entries}`. Authenticated `GET /api/matches/:id/predictions/me` returns the user's prediction history across cycles. A WebSocket `leaderboard` event contains the match, cycle, innings, and over and tells the client to refresh that cycle's standings. The event does not advance the ball cursor. Reconnecting clients should reload standings through REST because Redis Pub/Sub can miss events during disconnects.

The worker settles each over in one transaction. The cost grows with participation per over, and leaderboard reads aggregate settled rows. High-participation deployments should measure settlement transaction size and query latency before introducing a materialized ranking.

## Verification

Phase readiness is PASS. `npm test` passed 48 tests (47 server and one client) against local replica-set MongoDB and Redis. Tests cover authentication, strict validation, duplicate and concurrent submissions, the over-start race, illegal first deliveries, all nine bucket combinations, extras, repeat settlement, leaderboard totals, stale cycle rejection, voids and real WebSocket notification delivery.
