# WebSocket 50-Client Load Test Report

- **Two-Instance Startup:** Both `localhost:4000` and `localhost:4001` started and returned HTTP 200 on `/api/health`.
- **50-Client Load Script (`scripts/load-ws.js`):** **BLOCKED** — `scripts/load-ws.js` requires `LOAD_ADMIN_TOKEN` from `POST /api/auth/login` with an admin account, and `seed:admin` refused to elevate the existing fan account `ADMIN_EMAIL` without modifying existing DB records.
- **Automated WS Verification (`server/test/websocket.test.js`):** **3/3 tests passed** (bounded paused client + replay, Redis interruption repair, two-hub ordered replay).
