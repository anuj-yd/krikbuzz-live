# Bugs and Missing Features

- **No Critical or High-severity code defects** found in the local test suite (`63/63` server tests, `6/6` client tests, `0` lint errors).
- **Operational Gaps (Environment/External):**
  1. `AI_ENABLED=false` in `server/.env` (live OpenRouter verification blocked).
  2. Single-instance local setup (50-client 2-instance `scripts/load-ws.js` blocked).
  3. No live cloud deployment URL (deployment verification blocked).
