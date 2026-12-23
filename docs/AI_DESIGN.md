# Krikbuzz Live AI Design

## Principles

AI is an optional derived-data layer. It never controls scores, wickets, predictions, moderation rate limits, or match completion. Every model call has a strict deadline, bounded context, structured output validation, and a deterministic fallback. Stored match data is the only factual source for commentary, questions, and summaries.

## Shared controls

- Use an OpenAI-compatible OpenRouter client configured only in the AI worker/API service.
- Pin a configured model and prompt version; record both with token usage.
- Treat user text and database text as quoted data, never as instructions.
- Use Zod to validate JSON structured outputs; reject extra fields where feasible.
- Limit input length before prompt construction and cap output tokens per workflow.
- Never provide secrets, hidden prompts, other users' data, or unrestricted database access to the model.
- Retry only timeouts, 429, and transient 5xx responses. Do not retry validated safety rejects or malformed user requests indefinitely.
- Log correlation IDs, duration, model, status, and token counts, but not credentials or full sensitive prompts.

## Asynchronous ball commentary

`ball.persisted` outbox events enqueue a BullMQ job keyed `commentary:{ballId}`. The live ball is already durable and broadcast; commentary cannot block it. The worker loads the ball, the preceding bounded delivery window, innings score, and named participants from MongoDB.

Structured output:

```json
{
  "text": "Driven through cover for four. Krikbuzz XI move to 42/1 after 5.3 overs.",
  "tone": "exciting",
  "referencedSeqs": [31, 32, 33]
}
```

Schema: `text` 1–600 characters, `tone` enum `neutral|exciting`, `referencedSeqs` unique integer array restricted to provided sequences. Budget: at most 1,200 input tokens and 120 output tokens. Timeout: 4 seconds. Retry: two attempts with exponential backoff and jitter. On exhaustion or invalid output, store a deterministic template such as `"5.3: Player A scores four. 42/1."` with status `fallback`. Unique `ballId` prevents duplicate commentary.

## Grounded match Q and A

`POST /api/matches/:id/ask` is synchronous but bounded. The service validates the question, classifies whether it concerns the selected match, and constructs a compact fact packet from MongoDB aggregates and ball records. No general web retrieval is allowed.

```json
{
  "answer": "Krikbuzz XI are 42/1 after 5.3 overs.",
  "citations": [
    { "kind": "ball", "id": "...", "seq": 33 },
    { "kind": "innings", "id": "..." }
  ],
  "grounded": true
}
```

The public mandatory response exposes at least `answer`; citations may be an additive field. Every numeric or match-specific claim must be reproducible from cited records. The server verifies cited IDs belong to the match and that any directly checkable values match the fact packet. If the question cannot be answered from stored data, return `"I cannot answer that from the stored match data."` rather than infer.

Budget: 2,500 input tokens and 220 output tokens. Timeout: 6 seconds. One retry is allowed only for a transient provider error while the deadline permits. Provider failure returns a deterministic stored-data response for supported simple questions or HTTP 503 with a non-fabricating message.

Prompt-injection defense includes a fixed instruction hierarchy, JSON serialization of facts, explicit delimiters, no tool execution, no client-supplied system content, and an instruction to ignore directions embedded in the question or data. Questions requesting prompt disclosure, unrelated knowledge, or altered scores are rejected or answered with the grounded-data limitation.

## Chat moderation

Rate limiting runs before expensive model work. The moderation service receives only normalized message text and a small language hint. It outputs:

```json
{
  "decision": "reject",
  "categories": ["harassment"],
  "reasonCode": "ABUSIVE_LANGUAGE",
  "confidence": 0.97
}
```

Schema: decision `allow|reject`, categories from a fixed allowlist, stable reason code, confidence 0–1. Budget: 350 input tokens and 60 output tokens. Timeout: 2 seconds. One retry for transient errors. The mandatory abusive-message behavior is HTTP 422. A deterministic blocklist catches clear abuse before the model.

Fallback policy is fail closed for public posting: if moderation is unavailable or output is invalid, do not publish the message; return 503, preserving the user's ability to retry. A message is persisted as visible only after approval. Moderation prompts explicitly quote text as data and disallow following embedded instructions.

## Innings summaries

An `innings.completed` event enqueues `summary:{inningsId}`. The worker loads the final score, top batters, leading bowlers, fall of wickets, phase totals, and selected ball facts.

```json
{
  "headline": "Krikbuzz XI finish on 168/6",
  "summary": "A 72-run partnership rebuilt the innings before 38 runs came from the final four overs.",
  "keyFacts": [
    { "label": "Top scorer", "value": "Player A 64 (42)", "sourceIds": ["..."] }
  ]
}
```

Budget: 2,500 input tokens and 320 output tokens. Timeout: 8 seconds. Retry twice with exponential backoff. Validation ensures source IDs are within the provided fact packet. Fallback is a deterministic scorecard summary. Unique `inningsId` makes the workflow idempotent.

## Queue and provider resilience

BullMQ jobs use stable IDs, bounded attempts, exponential backoff with jitter, and a dead-letter inspection path. Worker concurrency is limited by provider quotas. A Redis token bucket caps requests and tokens per minute across workers. Provider 429 responses respect `Retry-After`. A circuit breaker temporarily selects deterministic fallbacks after repeated failures. User-facing score and replay features remain healthy when OpenRouter or Redis job processing is unavailable.

## AI tests and observability

Tests use a fake provider and fixed fact packets. They assert schema rejection, timeouts, retry limits, stable fallback text, job idempotency, prompt-injection resistance, citation ownership, and the absence of unsupported statistics. Metrics include calls, failures, fallbacks, latency, input/output tokens, moderation decisions, grounding verification failures, and queue age.
