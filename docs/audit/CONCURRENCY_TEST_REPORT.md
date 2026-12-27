# Concurrency Test Report

All concurrency tests executed via `npm test -w @krikbuzz/server` against live MongoDB (`rs0`) and Redis:
- **50 simultaneous duplicate signups:** **PASS** (`auth.integration.test.js` — exactly 1 user created).
- **Concurrent duplicate predictions & over-start lock race:** **PASS** (`match.integration.test.js` — atomic locking verified).
- **Cross-instance 5-attempt chat rate limit:** **PASS** (`match.integration.test.js`).
- **Idempotent settlement & leaderboard refresh:** **PASS** (`match.integration.test.js`).
