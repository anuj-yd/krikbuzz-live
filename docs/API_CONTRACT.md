# Krikbuzz Live API Contract

## Conventions

Base path is `/api`; JSON uses UTF-8. Requests with bodies require `Content-Type: application/json`. Timestamps are ISO 8601 UTC strings. IDs are strings. Unknown request fields are rejected. Protected endpoints require `Authorization: Bearer <JWT>`. Public score and leaderboard reads require no authentication.

Validation failures use:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "details": [
      { "path": "password", "message": "Must contain at least 8 characters" }
    ]
  }
}
```

Common statuses: `400` malformed syntax/query, `401` missing or invalid authentication, `403` insufficient role, `404` resource absent, `409` uniqueness/state conflict, `422` valid request rejected by domain/moderation, `429` rate limited, `500` unexpected error, `503` dependency temporarily unavailable.

## Health

### `GET /api/health`

Public liveness endpoint.

`200`:

```json
{ "status": "ok" }
```

## Authentication

### `POST /api/auth/signup`

Public. Body:

```json
{ "email": "fan@example.com", "password": "strong-password", "name": "A Fan" }
```

Validation: valid email up to 254 characters, password 8–128 characters, name 1–80 characters. Password policy may become stronger without changing the shape.

`201`:

```json
{
  "token": "eyJ...",
  "user": {
    "id": "...",
    "email": "fan@example.com",
    "name": "A Fan",
    "role": "fan"
  }
}
```

Errors: `400` validation, `409 EMAIL_IN_USE`, `429` abuse protection.

### `POST /api/auth/login`

Public. Body:

```json
{ "email": "fan@example.com", "password": "strong-password" }
```

`200` returns the same mandatory `{token,user}` shape. Errors: `400` validation, `401 INVALID_CREDENTIALS` with a generic message, `429` throttled. Disabled users receive `403`.

### `GET /api/auth/me`

Requires a valid Bearer token. `200`:

```json
{
  "user": {
    "id": "...",
    "email": "fan@example.com",
    "name": "A Fan",
    "role": "fan"
  }
}
```

Errors: `401 AUTH_REQUIRED` for a missing or malformed Bearer header and `401 INVALID_TOKEN` for an invalid, expired, unsupported-algorithm, or deleted-user token.

## Matches and balls

### `GET /api/matches`

Public. `200`:

```json
{
  "matches": [
    {
      "id": "demo",
      "name": "Krikbuzz XI vs World XI",
      "status": "live",
      "cycleId": "...",
      "innings": 1,
      "score": { "runs": 42, "wickets": 1, "overs": "5.3", "runRate": 7.64 },
      "lastSeq": 33
    }
  ]
}
```

The `demo` match must always be present under healthy operation.

### `GET /api/matches/:id/balls?since=seq`

Public. `id` accepts the public match ID. `since` is an integer at least zero and defaults to zero. Results are ascending and bounded; a future `limit` query may be added without changing the mandatory shape.

`200`:

```json
{
  "balls": [
    {
      "type": "ball",
      "seq": 34,
      "matchId": "demo",
      "cycleId": "...",
      "innings": 1,
      "over": 5,
      "delivery": 4,
      "batter": { "id": "p1", "name": "Player A" },
      "bowler": { "id": "p8", "name": "Player B" },
      "runs": { "batter": 4, "extras": 0, "total": 4 },
      "extras": { "type": "none", "runs": 0 },
      "isLegal": true,
      "wicket": null,
      "score": { "runs": 46, "wickets": 1, "overs": "5.4", "runRate": 7.89 },
      "occurredAt": "2026-12-23T16:15:00.000Z"
    }
  ]
}
```

Errors: `400` invalid cursor, `404 MATCH_NOT_FOUND`.

## WebSocket

### `GET /ws?matchId=id&since=seq` upgrade

Public score stream; optional bearer token may be supplied according to deployment transport policy. Both query values are validated before acceptance. Every ball message contains `type:"ball"` and an increasing integer `seq`.

Initial control message after replay:

```json
{ "type": "ready", "matchId": "demo", "lastSeq": 34, "protocolVersion": 1 }
```

Error messages have `{ "type":"error", "code", "message" }`. Invalid upgrade requests receive HTTP `400`; missing match receives `404`. Server closes use documented retryable codes for heartbeat timeout, slow consumer, and shutdown. Clients deduplicate by sequence and reconnect using their last contiguous sequence.

## Predictions

### `POST /api/matches/:id/predictions`

Authenticated user. Body:

```json
{ "innings": 1, "over": 6, "bucket": "6-10" }
```

`201`:

```json
{
  "prediction": {
    "id": "...",
    "matchId": "demo",
    "cycleId": "...",
    "innings": 1,
    "over": 6,
    "bucket": "6-10",
    "status": "pending"
  }
}
```

Prediction overs are one-based. The server selects the active cycle. Clients may send `expectedCycleId` to reject stale submissions. Errors include `400` for invalid fields, `401` for missing authentication, `404` for unknown matches, and `409` for duplicate or ineligible predictions. See the [Phase 5 report](PHASE_5_REPORT.md) for the eligibility and settlement rules.

### `GET /api/matches/:id/predictions/me`

Requires a Bearer token. Returns `{"predictions":[...]}` for the authenticated user, newest first, across match cycles.

### `GET /api/matches/:id/leaderboard`

Public. Supply `?cycleId=` for a historical cycle. The default is the active cycle.

`200`:

```json
{
  "cycleId": "...",
  "entries": [
    {
      "rank": 1,
      "userId": "...",
      "name": "A Fan",
      "points": 23,
      "predictionsCount": 3,
      "correctPredictions": 2
    }
  ]
}
```

Errors: `404 MATCH_NOT_FOUND`.

## Chat

### `POST /api/matches/:id/chat`

Authenticated user. Body: `{ "text": "What a shot!" }`; normalized length 1–500.

`201`:

```json
{
  "message": {
    "id": "...",
    "user": { "id": "...", "name": "A Fan" },
    "text": "What a shot!",
    "createdAt": "2026-12-23T16:15:02.000Z"
  }
}
```

Errors include `400` for invalid text, `401` for missing authentication, `404` for missing matches, `422 CHAT_REJECTED`, and `429 CHAT_RATE_LIMITED` with `Retry-After` after five attempts in a rolling ten-second window across instances. Moderation or limiter unavailability returns `503`.

### `GET /api/matches/:id/chat`

Public. Optional `limit` defaults to 25 and accepts 1–100. Pass the previous page's `nextCursor` as `before`. Returns `{messages,nextCursor}` with approved messages newest first. A null cursor marks the end.

## Grounded questions

### `POST /api/matches/:id/ask`

Authenticated user to control cost. Body: `{ "question": "Who is the top scorer?" }`, 1–500 characters.

`200` mandatory shape:

```json
{ "answer": "Player A is the top scorer with 64 runs." }
```

Unsupported questions return `200` with `{"answer":"I don't have enough match data to answer that question."}`. Provider errors return the deterministic answer when the snapshot contains sufficient facts. Errors include `400`, `401`, `404`, `429 ASK_RATE_LIMITED` with `Retry-After`, and `503 ASK_UNAVAILABLE` if rate limiting cannot be enforced. See the [Phase 7 report](PHASE_7_REPORT.md) for supported intents and snapshot scope.

## Simulation

### `POST /api/matches/:id/simulate`

Authenticated admin only. Body may be empty. It requests or triggers one simulation step according to environment policy; it does not bypass fencing or scoring transactions.

`202`:

```json
{ "status": "accepted", "matchId": "demo" }
```

Errors: `401`, `403`, `404`, `409 SIMULATOR_BUSY`, `422 MATCH_NOT_SIMULATABLE`. Role enforcement is server-side.

## Additional read endpoints

Later phases may add paginated chat history, commentary, innings summaries, authenticated profile, and readiness endpoints. They must remain additive and must not rename or alter mandatory response fields.
