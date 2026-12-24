# Phase 6 Fan Chat and Moderation

Authenticated `POST /api/matches/:id/chat` accepts a strict JSON object with a plain-text `text` field of 1 to 500 characters after trimming. The server takes user identity and name from the authenticated account. Public `GET /api/matches/:id/chat?limit=25&before=<cursor>` returns newest-first approved messages and `nextCursor`. The page limit is 100.

All instances share an atomic Redis rolling window using Redis server time. Up to five authenticated submissions may proceed in any ten-second window. Invalid text and moderation rejections consume an attempt. A blocked attempt returns 429 with `Retry-After`. Invalid HTTP JSON rejected by Express never reaches the chat limiter.

Plain-text validation rejects markup and control characters. Deterministic spam checks reject repeated-character floods and excessive links. Other eligible messages go to OpenRouter as a JSON string field separate from system instructions. The moderation prompt covers English, Hindi and Hinglish. The client validates the structured verdict, including consistency between category and decision. Rejections return 422. Provider outage, invalid output and missing moderation configuration return 503. Prompts and provider reasons stay private.

An approval is recorded in the same MongoDB transaction as its outbox event. The dispatcher retries an unacknowledged event after the claim lease expires. The WebSocket frame is `{type:"chat",matchId,message}`, carries the same stable message ID as the response and history, and leaves the ball cursor unchanged. Consumers can deduplicate using this ID and recover missed chat from REST history. The demo shell renders history with React text nodes and refreshes every three seconds. Submission is available through the authenticated API.

Configure `OPENROUTER_API_KEY` and `OPENROUTER_MODERATION_MODEL` for chat. The model must support structured JSON schema output. `OPENROUTER_TIMEOUT_MS` and `OPENROUTER_RETRIES` default to 2000 and 1. The opt-in provider smoke is `npm run check:moderation -w @krikbuzz/server` with `RUN_OPENROUTER_SMOKE=1` and provider credentials in the environment. The automated suite uses mocked OpenRouter responses and locally running MongoDB, Redis and WebSocket connections.

## Verification

Phase 6 passed. The final suite passed 52 tests, including 50 server tests and two client tests. ESLint, Prettier and the Vite production build passed. The real-provider smoke was left opt-in and was not run.
