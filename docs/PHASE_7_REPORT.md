# Phase 7 Match AI

Set `AI_ENABLED=true` to start the background BullMQ pipeline. Set `OPENROUTER_API_KEY`, `OPENROUTER_COMMENTARY_MODEL`, `OPENROUTER_ASK_MODEL`, and `OPENROUTER_MODERATION_MODEL` on the server. The default OpenRouter base URL is `https://openrouter.ai/api/v1`. Models must support structured JSON output.

Ball transactions persist the score and outbox event. The dispatcher publishes the ball before the separate enqueue loop sees the published marker. Each ball frame includes an immediate deterministic line. BullMQ jobs use a deterministic match/sequence ID for commentary and a distinct job kind for the final ball of an innings. The enqueue marker survives API restart. MongoDB artifact IDs and transactional artifact/outbox writes prevent duplicate durable output on job retries. Missing or invalid AI output results in a persisted fallback status. Pub/Sub publishes commentary and three-highlight innings summaries separately from balls.

The demo feed uses sequence numbers to replace fallback commentary on the existing row. REST ball history includes saved commentary or the deterministic line, which also lets a fresh page load recover saved wording. Live delivery and job completion are independent.

Authenticated `POST /api/matches/:id/ask` accepts a question up to 500 characters and allows five attempts in ten seconds per user across API instances. Intent matching supports the documented score, scoring leader, wicket leader, run rate, required rate, recent balls, last wicket, boundaries, highest completed over, partnership and last completed result queries. Statistics refer to the current innings unless the intent is the last completed result. The backend reads a consistent snapshot and passes only the formatted facts and sequence metadata to the provider. Unsupported questions use the specified non-answer. Prompt text is never run as code or sent as a provider instruction.

For commentary, questions and summaries, the provider chooses among wording generated from verified facts. Exact membership rejects unsupported names, quantities and claims. This constrains language variety while keeping the fallback and generated output factual. Summaries contain exactly three distinct verified highlights even when the provider fails.

## Cost and operation

At the default one ball per three seconds, plan for about 20 commentary requests per minute of active simulation, plus one request per completed innings and demand-driven Q&A and chat moderation. Enabling AI also lets the worker process previously published balls with pending enqueue markers. BullMQ limits background job starts to `AI_JOBS_PER_MINUTE` (default 30) with concurrency two per worker. Q&A and chat have independent per-user Redis quotas.

The shared client caps output with `OPENROUTER_MAX_OUTPUT_TOKENS` (default 180) and lower per-workflow caps. Inputs are bounded fact packets. Requests have a configurable timeout and bounded retry count, exponential jittered backoff, and rate-limit handling. A process-local circuit opens after five consecutive provider failures or a long retry instruction. Logs report numeric token usage, circuit state, queue depth, job latency and fallback status. Prices depend on configured model rates and actual token usage. Set provider-side spend limits for a project-wide budget.

The opt-in real-provider smoke is `npm run check:ai -w @krikbuzz/server` with `RUN_OPENROUTER_SMOKE=1` and credentials. It makes three small provider requests. The default test suite uses deterministic provider fixtures.

## Verification

Phase 7 passed. `npm test` passed 59 tests, including 56 server and three client tests. The suite used real MongoDB, Redis and BullMQ with mocked provider responses. An open commentary request did not block a second ball commit, and a failed request retained deterministic commentary. The suite also exercised invalid output, timeout, rate limits, circuit opening, snapshot answers, duplicate output suppression, and summary validation. ESLint, Prettier and the production build passed. The live OpenRouter smoke was left opt-in and was not run.
