# Remaining Issues

- **P0 (Submission blockers):**
  - Live cloud deployment not yet performed (**BLOCKED** pending Vercel, persistent Node.js host, MongoDB Atlas, Redis Cloud credentials).
- **P1 (Mandatory requirement gaps):**
  - Live OpenRouter verification (`AI_ENABLED=false` in `server/.env`). Fix: set `AI_ENABLED=true` with a valid OpenRouter key and run a bounded commentary/Q&A/moderation smoke test.
- **P2 (Engineering, reliability, and UX):**
  - Browser automation (`DevToolsActivePort` unavailable). Fix: inspect `http://localhost:5173` in Chrome DevTools across `320px`–`1920px`.
- **P3 (Good-to-have and bonus):**
  - Live HTTPS Web Push delivery. Fix: configure VAPID keys over HTTPS.
