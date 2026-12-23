# Krikbuzz Live Database Design

## Data ownership

MongoDB is authoritative for identity, match state, ball history, predictions, chat, commentary, summaries, and outbox events. Redis contains only reconstructable coordination and delivery state. All identifiers are MongoDB ObjectIds internally except `Match.publicId`, which exposes stable values such as `demo`.

```mermaid
erDiagram
  USER ||--o{ PREDICTION : makes
  USER ||--o{ CHAT_MESSAGE : writes
  MATCH ||--o{ MATCH_CYCLE : loops_as
  MATCH ||--o{ BALL : contains
  MATCH_CYCLE ||--|{ INNINGS : contains
  INNINGS ||--o{ OVER : contains
  OVER ||--o{ BALL : groups
  OVER ||--o{ PREDICTION : receives
  USER ||--o{ LEADERBOARD_ENTRY : owns
  MATCH_CYCLE ||--o{ LEADERBOARD_ENTRY : scores
  BALL ||--o| COMMENTARY : receives
  INNINGS ||--o| INNINGS_SUMMARY : receives
  MATCH ||--o{ CHAT_MESSAGE : hosts
  MATCH ||--o{ OUTBOX_EVENT : emits
```

## Common conventions

- All schemas use `timestamps: true` and optimistic concurrency where mutable.
- Server-generated strings are trimmed; enum and numeric ranges are validated in both Zod and Mongoose.
- Snapshot fields are immutable historical facts. Mutable aggregate documents are updated transactionally.
- Dates are UTC. Public responses serialize IDs as strings.
- Soft deletion is not used for balls, predictions, or scores. Administrative deletion is outside scope.

## Schemas and indexes

### User

```text
email: normalized lowercase string, required
passwordHash: string, required, select:false
name: string 1..80, required
role: enum(fan, admin), default fan
```

Indexes: unique `{ email: 1 }`. `passwordHash` uses `select:false` and is never returned publicly. Public signup always writes `role:fan`; only the explicit environment-driven seed command creates an administrator.

### Match

```text
publicId: string, required (demo for always-live match)
name: string
format: enum(T20)
teams: [{ id, name, shortName, players:[{ id, name, role }] }]
status: enum(scheduled, live, completed, paused)
activeCycleId: ObjectId optional
nextSeq: integer >= 0
simulatorFence: integer >= 0
```

Indexes: unique `{ publicId: 1 }`; `{ status: 1 }`. `nextSeq` is monotonically incremented and never reset across cycles.

### MatchCycle

```text
matchId: ObjectId
cycleNumber: integer >= 1
status: enum(pending, live, completed, abandoned)
teamOrder: [teamId, teamId]
startedAt, completedAt: dates
winnerTeamId: string optional
resultText: string optional
```

Indexes: unique `{ matchId: 1, cycleNumber: 1 }`; `{ matchId: 1, status: 1 }`. A new cycle represents a new replay of the demo fixture and owns new innings, overs, and predictions.

### Innings

```text
matchId, cycleId: ObjectId
number: enum(1, 2)
battingTeamId, bowlingTeamId: string
status: enum(pending, live, completed, abandoned)
runs, wickets, legalBalls, extras: nonnegative integers
target: positive integer optional for innings 2
currentBatterIds: [strikerId, nonStrikerId]
currentBowlerId: string optional
batters: [{ playerId, runs, balls, fours, sixes, dismissal }]
bowlers: [{ playerId, legalBalls, runsConceded, wickets, wides, noBalls }]
startedAt, completedAt: dates
version: integer
```

Indexes: unique `{ matchId: 1, cycleId: 1, number: 1 }`; `{ cycleId: 1, status: 1 }`.

### Ball

```text
matchId: ObjectId, required
cycleId: ObjectId, required
innings: enum(1, 2), required
over: integer 0..19, required
delivery: integer >= 1, required (event ordinal within over, includes illegal balls)
legalBallNumber: integer 0..6 (completed legal balls after event)
seq: integer >= 1, required, globally increasing for match
batter: { id, name }, required
nonStriker: { id, name }, required
bowler: { id, name }, required
runs: { batter: integer >= 0, extras: integer >= 0, total: integer >= 0 }
extras: { type: enum(none, wide, noBall, bye, legBye), runs: integer >= 0 }
wicket: { occurred:boolean, type, playerId, creditedToBowler:boolean } optional
isLegal: boolean, required
score: { runs, wickets, legalBalls, overs, runRate, target, runsRequired, ballsRemaining }
occurredAt: date, required
createdAt, updatedAt: dates
```

Indexes: unique `{ matchId: 1, seq: 1 }` as required; unique `{ cycleId: 1, innings: 1, over: 1, delivery: 1 }`; replay index `{ matchId: 1, seq: 1, createdAt: 1 }`. Validate `runs.total = runs.batter + runs.extras`, extra detail consistency, and legal-ball rules.

### Over

```text
matchId, cycleId: ObjectId
innings: enum(1, 2)
number: integer 0..19
status: enum(pending, live, completed, abandoned)
legalBalls: integer 0..6
runs, wickets: nonnegative integers
firstSeq, lastSeq: integer optional
predictionLockedAt, completedAt: dates optional
actualBucket: enum(0-5, 6-10, 11+) optional
```

Indexes: unique `{ cycleId: 1, innings: 1, number: 1 }`. Creating/transitioning an over to `live` atomically sets `predictionLockedAt` before its first ball.

### Prediction

```text
userId, matchId, cycleId: ObjectId
innings: enum(1, 2)
over: integer 0..19
bucket: enum(0-5, 6-10, 11+)
status: enum(pending, settled, void)
actualBucket: enum(...) optional
points: enum(0, 3, 10) optional
settledAt, voidedAt: dates optional
```

Required unique index: `{ userId: 1, matchId: 1, cycleId: 1, innings: 1, over: 1 }`. Index `{ matchId: 1, cycleId: 1, status: 1 }` supports settlement. `cycleId` makes the same user/innings/over legal in a later demo loop without colliding with the immutable prediction from an earlier loop.

### LeaderboardEntry

```text
userId, matchId, cycleId: ObjectId
points, correct, adjacent, incorrect, voided: nonnegative integers
lastSettledOver: { innings, over } optional
```

Indexes: unique `{ userId: 1, matchId: 1, cycleId: 1 }`; ranking `{ matchId: 1, cycleId: 1, points: -1, correct: -1, updatedAt: 1 }`. Settlement updates prediction and leaderboard in one transaction.

### ChatMessage

```text
matchId, cycleId, userId: ObjectId
text: normalized string 1..500
moderation: { status: pending|approved|rejected|failed, categories:[string], reasonCode }
status: enum(pending, visible, rejected)
```

Indexes: `{ matchId: 1, cycleId: 1, createdAt: -1 }`; `{ userId: 1, createdAt: -1 }`. Redis enforces the cross-instance 5/10-second limit; MongoDB remains the message audit record.

### Commentary

```text
matchId, cycleId, ballId: ObjectId
seq: integer
text: string 1..600
style: enum(neutral, exciting)
model, promptVersion: strings
status: enum(generated, fallback, failed)
tokenUsage: { input, output }
```

Indexes: unique `{ ballId: 1 }`; `{ matchId: 1, seq: 1 }`. Unique ball identity makes retries idempotent.

### InningsSummary

```text
matchId, cycleId, inningsId: ObjectId
text: string 1..2000
facts: [{ key, value, sourceIds:[ObjectId] }]
model, promptVersion: strings
status: enum(generated, fallback, failed)
tokenUsage: { input, output }
```

Indexes: unique `{ inningsId: 1 }`.

### OutboxEvent

```text
eventId: UUID string
aggregateType: enum(match, ball, over, innings, chat, commentary)
aggregateId: ObjectId|string
matchId, cycleId: ObjectId optional
seq: integer optional
type: string
schemaVersion: integer
payload: object, bounded and non-secret
status: enum(pending, processing, published, dead)
attempts: integer
availableAt, lockedAt, publishedAt: dates optional
lockedBy: string optional
lastError: bounded string optional
```

Indexes: unique `{ eventId: 1 }`; claim index `{ status: 1, availableAt: 1, lockedAt: 1 }`; `{ matchId: 1, seq: 1 }`. TTL may remove published events only after the maximum replay/audit retention window; pending or dead events never expire automatically.

## Transaction boundaries

The simulator transaction increments `Match.nextSeq`, verifies its fencing token, updates Innings and Over aggregates, inserts Ball, and inserts `ball.persisted` OutboxEvent. Prediction settlement transaction marks the completed Over, settles all pending predictions, and updates leaderboard entries. New-cycle transaction completes the current cycle, creates the next cycle/innings, and updates `Match.activeCycleId` without resetting `nextSeq`.
