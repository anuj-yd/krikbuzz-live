# Phase 8 React Match Centre

The browser now provides a match list, live centre, login, signup, profile with prediction history, protected simulator controls, and a not-found page. The green scorecard and light and dark themes use native forms, visible focus indicators, responsive navigation, and reduced-motion support.

The match centre reads current and previous innings scorecards, run rates, prediction eligibility, and saved summaries from the match API. Public chat combines persisted history and live WebSocket events. Predictions, chat submissions, and Ask the Match use the existing authenticated routes and display their server results. Account tokens are scoped to the browser tab session.

Each mounted match screen owns one socket and resumes from its last contiguous ball. Matching delivery history is stored with the cursor in session storage and is checked against the server before reuse. Gaps close the socket and trigger server replay with capped exponential backoff and jitter. REST score snapshots supply authoritative totals and cycle context. Commentary updates existing delivery rows. A reconnect also refreshes chat, standings, predictions, and summaries.

## Verification

The Playwright suite runs against a dedicated MongoDB test database, local Redis, the real Express and WebSocket server, and a local fixture for OpenRouter. It checks signup and login, prediction submission and repeat prevention, live score updates, offline replay, leaderboard updates, chat rejection, grounded Q&A, profile history, admin authorization, loading, errors, and the not-found route.

Run `npm run test:e2e -w @krikbuzz/client` with the local Docker services running. The runner defaults to installed Edge. Set `PLAYWRIGHT_CHANNEL` to use a different installed browser. Responsive captures are generated under `client/test-results` at 320, 375, 768, 1024 and 1440 pixels, including a dark-theme desktop view.

The final run passed 60 unit and integration tests and three browser tests. ESLint, Prettier, and the production build passed. The rendered match centre was inspected at all five widths and in the dark theme. The viewport checks assert that the page does not scroll horizontally.
