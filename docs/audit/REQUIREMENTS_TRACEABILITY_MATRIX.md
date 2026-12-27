# Requirements Traceability Matrix

| Requirement ID | Requirement | Implementation File & Line | Verification Method | Expected Result | Actual Result | Status | Severity | Recommended Action |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| M1 | Auth, RBAC, 50-concurrent signup | `server/src/services/auth.service.js` | `auth.integration.test.js` | 12/12 pass | 12/12 pass | PASS | — | None |
| M2 | Cricket engine & simulator | `server/src/cricket/engine.js` | `cricket-engine.test.js`, live API | 9/9 pass, `lastSeq > 0` | 9/9 pass, `lastSeq: 75` | PASS | — | None |
| M3 | WS delivery & replay | `server/src/websocket/hub.js` | `websocket.test.js` | 3/3 pass | 3/3 pass | PASS | — | Run `scripts/load-ws.js` with 2 instances |
| M3-Load | 50-client 2-instance WS load | `scripts/load-ws.js` | Live 2-instance run | <1000ms p99 | Not executed (1 instance) | BLOCKED | Medium | Start 2nd instance on 4001 and run |
| M4 | Predictions & leaderboard | `server/src/services/prediction.service.js` | `match.integration.test.js` | 19/19 pass | 19/19 pass | PASS | — | None |
| M5 | Fan chat & rate limit | `server/src/middleware/chat-rate-limit.js` | `match.integration.test.js` | 429 on 6th msg | Verified | PASS | — | None |
| M6 | AI commentary & Q&A | `server/src/services/ai-grounding.js` | `openrouter.test.js`, `match.integration.test.js` | Grounded answers | Mocked pass; live `AI_ENABLED=false` | PARTIAL | Low | Enable `AI_ENABLED=true` for live check |
| M7 | Frontend & UX | `client/src/app/shell.jsx` | `shell.test.jsx`, `phase10.test.jsx` | 6/6 pass | 6/6 pass; browser tool blocked | PARTIAL | Low | Inspect in Chrome with remote debugging |
| G1 | 2-instance Redis Pub/Sub | `server/src/websocket/hub.js` | `websocket.test.js` | Ordered across 2 hubs | Passed | PASS | — | None |
| G2 | AI innings summary | `server/src/services/ai-jobs.js` | `match.integration.test.js` | 3 highlights once | Passed | PASS | — | None |
| Bonus A | Wicket push notifications | `server/src/services/push.service.js` | `push.test.js`, `phase10.test.jsx` | Deduplicated push | Unit pass; live HTTPS blocked | PARTIAL | Low | Configure VAPID + HTTPS |
| Bonus B | Offline PWA scorecard | `client/public/sw.js`, `client/src/app/offline-store.js` | `npm run build`, code inspection | Installable + offline | Verified | PASS | — | None |
| Bonus C | Voice Ask the Match | `client/src/app/shell.jsx` | `phase10.test.jsx` | Fallback + transcription | Passed | PASS | — | None |
