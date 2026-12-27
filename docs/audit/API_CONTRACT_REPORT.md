# API Contract Verification Report

| ID | Endpoint | Expected Behavior | Actual Behavior | HTTP Status | Verdict |
| --- | --- | --- | --- | --- | --- |
| API-01 | `GET /api/health` | `{"status":"ok"}` | `{"status":"ok"}` | 200 | **PASS** |
| API-02 | `POST /api/auth/signup` | `{"token":"...","user":{...}}` | Verified via `auth.integration.test.js` | 201 | **PASS** |
| API-03 | `POST /api/auth/login` | `{"token":"...","user":{...}}` | Verified via `auth.integration.test.js` | 200 | **PASS** |
| API-04 | `GET /api/matches` | Contains `demo` match | Returned `demo` (`lastSeq: 75`) | 200 | **PASS** |
| API-05 | `GET /api/matches/demo/balls?since=0` | Ascending `balls` array | Verified via `match.integration.test.js` | 200 | **PASS** |
| API-06 | `WS /ws?matchId=demo&since=0` | Native `ws` `{"type":"ball","seq":...}` | Verified via `websocket.test.js` | 101 | **PASS** |
| API-07 | `POST /api/matches/demo/predictions` | Bearer auth, `0-5`/`6-10`/`11+` | Verified via `match.integration.test.js` | 201 | **PASS** |
| API-08 | `GET /api/matches/demo/leaderboard` | Ranked cycle leaderboard | Verified via `match.integration.test.js` | 200 | **PASS** |
| API-09 | `POST /api/matches/demo/chat` | Auth, moderation, 5/10s limit | Verified via `match.integration.test.js` | 201 | **PASS** |
| API-10 | `POST /api/matches/demo/ask` | `{"answer":"..."}` grounded | Verified via `match.integration.test.js` | 200 | **PASS** |
| API-11 | `POST /api/matches/demo/simulate` | Admin-only (`403` for fan) | Verified via `match.integration.test.js` | 201/403 | **PASS** |
