# Phase 9 Security Evidence

`npm audit --json` reported zero known vulnerabilities and exited zero. No force upgrade was applied.

| Control                | Evidence or remaining risk                                                                                                                                                                                                                                                                          |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| JWT and roles          | `jwt.service.js` restricts HS256 and verifies issuer, audience and expiry. Middleware reloads the account and enforces admin simulation. Missing, invalid, expired and wrong-algorithm tokens are rejected by tests.                                                                                |
| Credential storage     | bcrypt and a unique normalized email index are in use. Generic failed-login responses and a dummy comparison reduce account enumeration. Password hashes are excluded from public output.                                                                                                           |
| Validation and MongoDB | Strict Zod validation and explicit filters/fields are used at authentication, prediction and chat boundaries. No raw user object reaches a query selector on those paths. Mass assignment and invalid payload tests passed.                                                                         |
| XSS                    | Chat rejects markup in writes and React renders chat and author names as text. Browser and component coverage includes markup handling.                                                                                                                                                             |
| Origins                | HTTP CORS uses the configured origin and the browser cannot read a response using an unrelated origin. The native hub rejects mismatched Origin while permitting originless non-browser clients.                                                                                                    |
| Rate limits            | Signup/login use shared Redis counters. Chat and Ask use atomic Redis rolling windows and fail closed when the limiter is unavailable.                                                                                                                                                              |
| Secrets and errors     | Pino redacts authorization, cookies and known secret fields. Generic failures hide internal details. Malformed JSON previously returned 500 and could serialize the parser error containing the body. The handler now logs only the parser type and request ID and returns 400 or 413.              |
| AI grounding           | Fixed intents and exact candidate membership limit injection and hallucinations. Moderation treats chat as untrusted data and validates the structured verdict. Mocked failures passed. Configured live models failed the aggregate provider smoke, so live rejection quality cannot be signed off. |

The 50-signup test intentionally checks uniqueness below the rate-limiting layer. The test does not imply that production permits 50 signup attempts from one IP. Production account revocation at the individual token level and deployment proxy trust remain operational concerns. Review the documented service settings before exposing the app publicly.

### Live provider remediation

Set `OPENROUTER_API_KEY`, `OPENROUTER_COMMENTARY_MODEL`, `OPENROUTER_ASK_MODEL`, and `OPENROUTER_MODERATION_MODEL` in the server environment. Select providers and models that reliably support strict JSON schema output with the configured token budget. Use `OPENROUTER_TIMEOUT_MS` within the supported bounds and verify the three AI fixtures and both moderation fixtures through the smoke commands before release.

<details>
<summary>Preliminary local draft for reference</summary>

The independent rerun above supersedes the preliminary measurements below.

# Phase 9: Security Report

**Date:** 2026-12-25

## 1. Dependency Vulnerability Scan

- **Command:** `npm audit`
- **Result:** **0 vulnerabilities** found across workspace dependencies.

## 2. Security Controls Audited

- **JWT & Password Handling:** `server/src/services/jwt.service.js`, `server/src/services/password.service.js`, `server/src/models/user.model.js` — passwords hashed with bcrypt, never returned in API responses (`auth.integration.test.js` 11/11 passed).
- **Role Enforcement (RBAC):** `server/src/middleware/auth.js` — non-admin users receive `403` on admin-only routes (`/api/matches/:id/simulate`).
- **Input Validation:** Zod schemas in `server/src/validators/` (`auth.validator.js`, `match.validator.js`) validate all external request payloads.
- **Environment & Secrets:** `server/src/config/env.js` enforces minimum secret lengths (`ADMIN_PASSWORD >= 12` chars, `JWT_SECRET` required). Fixed `server/.env` `ADMIN_PASSWORD` during audit.
- **XSS Protection:** React renders text safely without `dangerouslySetInnerHTML` (verified in `client/test/shell.test.jsx` with `<img src=x onerror=alert(1)>` and `<b>Fan</b>`).
- **Prompt Injection & AI Grounding:** `server/src/services/chat-moderation.js` and `server/src/services/ai-grounding.js` keep user input isolated and fail closed on rejected/malformed verdicts (verified in `match.integration.test.js`).
- **Rate Limiting:** Distributed Redis sliding-window rate limiting on auth (`auth-rate-limit.js`) and chat (`chat-rate-limit.js`).

</details>
