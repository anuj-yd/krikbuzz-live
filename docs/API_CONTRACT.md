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

Errors: `400` invalid bucket/range, `401`, `404`, `409 PREDICTION_EXISTS`, `422 PREDICTION_LOCKED` if the over has started or innings is no longer live. Atomic state check and unique index decide conflicts.

### `GET /api/matches/:id/leaderboard`

Public. Optional future `cycleId`; default is active cycle.

`200`:

```json
{
  "cycleId": "...",
  "entries": [
    {
      "rank": 1,
      "user": { "id": "...", "name": "A Fan" },
      "points": 23,
      "correct": 2,
      "adjacent": 1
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
    "matchId": "demo",
    "user": { "id": "...", "name": "A Fan" },
    "text": "What a shot!",
    "createdAt": "2026-12-23T16:15:02.000Z"
  }
}
```

Errors: `400`, `401`, `404`, `422 ABUSIVE_MESSAGE`, `429 CHAT_RATE_LIMITED` after five accepted attempts in ten seconds across all API instances, `503 MODERATION_UNAVAILABLE`. Rejected messages are never broadcast as visible chat.

## Grounded questions

### `POST /api/matches/:id/ask`

Authenticated user to control cost. Body: `{ "question": "Who is the top scorer?" }`, 1–500 characters.

`200` mandatory shape:

```json
{ "answer": "Player A is the top scorer with 64 runs." }
```

An additive `citations` array may be included. If stored data cannot answer, the endpoint returns `200` with a clear non-answer. Errors: `400`, `401`, `404`, `429`, `503 AI_UNAVAILABLE`. It must never fabricate match statistics.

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
