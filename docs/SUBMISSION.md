# Evaluation submission checklist

**Deployment and release sign-off are BLOCKED.** See the [deployment instructions](DEPLOYMENT.md) and [independent audit](FINAL_AUDIT.md).

| Verification item                           | Status                            | Evidence or completion step                                                                                                                                  |
| ------------------------------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Public frontend and mobile UI               | BLOCKED remotely                  | Deploy Vercel, open the match deep link directly, and inspect 320 and 375 px widths. Phase 8 and Phase 9 provide local browser evidence.                     |
| Health, readiness, HTTPS and WSS            | BLOCKED remotely                  | Verify public DNS and certificate chain, probe both endpoints, and run the remote native socket harness.                                                     |
| Managed MongoDB and Redis security          | BLOCKED remotely                  | Confirm replica-set transactions, restricted access, verified TLS and Redis authentication. Secure URI validation and private API networking are configured. |
| Signup, login and role enforcement          | BLOCKED remotely                  | Use a throwaway account, check the current-user endpoint and confirm simulator returns 403 for a fan. Seed and verify the evaluator admin privately.         |
| Demo continuity, ordered replay and cadence | BLOCKED remotely                  | Watch the persisted sequence advance, disconnect and reconnect. Phase 9 found normal gaps above the strict 3,000 ms deadline.                                |
| Prediction lock and leaderboard             | BLOCKED remotely                  | Submit an eligible prediction and repeat it. Attempt a started over. Check the 409 responses and standings after settlement.                                 |
| Chat and grounded Q&A                       | BLOCKED remotely                  | Verify safe and rejected chat and supported and unsupported questions with real models. Prior real-provider smoke did not pass consistently.                 |
| Real AI commentary and summaries            | BLOCKED remotely                  | Confirm the dedicated worker starts, events reach clients and saved artifacts report generated status.                                                       |
| 50-client remote latency and replay         | BLOCKED                           | Synchronize clocks and run `npm run verify:remote` with the deployed origins. Save percentile, maximum and replay output.                                    |
| Optional PWA and push                       | Local PWA evidence; push excluded | Verify installed asset and deep-link behavior. The production profile excludes experimental push.                                                            |

## Requirement coverage

- M1 and M2 are implemented and have local replay evidence. The strict cadence gate is open, and the local 50-client connected latency gate passed.
- M3 and M4 passed local concurrency, cycle-scoped settlement and leaderboard checks.
- M5 through M7 passed deterministic local fixtures. Live provider validation remains open.
- G1 has local authentication, authorization and validation evidence. Public setup and managed credentials remain deployment checks.
- G2 has persistent processes, packaging, probes and restart instructions. Live soak, full service failure testing and remote capacity remain unverified.

## Phase 11 local checks

- `npm test` passed 63 server tests and 6 client tests. These counts include the working tree's Phase 10 client tests. The Redis recovery case interrupts the real Redis subscription and checks reconciliation before restoring live delivery.
- `npm run build` passed. Playwright exercised three browser scenarios including the match page at 320, 375, 768, 1024 and 1440 px.
- Both Dockerfiles built, the production Compose file passed `config --quiet`, and Caddy accepted the edge configuration. The API image ran as `node` and returned 200 on both health endpoints with local MongoDB and Redis. The simulator committed a ball, and the dedicated AI worker started with fixture configuration. Both exited with code zero on Docker stop. The frontend image served direct match navigation and the service worker with `Cache-Control: no-cache`.
- Git filename and credential-pattern scans found no tracked environment files, dependency trees, test output or matching key patterns in the existing history. Production values and the account password belong in private runtime configuration.

Attach the evaluated commit, verified public frontend and API origins, remote harness output, and [walkthrough](WALKTHROUGH.md). Keep the admin password and configuration keys out of the submission. See the [requirements matrix](REQUIREMENTS_MATRIX.md) and [local benchmark](PERFORMANCE_REPORT.md) for traceability.
