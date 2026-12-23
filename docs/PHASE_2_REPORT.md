# Phase 2 Authentication Authorization and Security Report

## Verdict

**PASS.** JWT/bcrypt authentication, database-backed authorization, Redis-backed authentication throttling, and environment-driven admin seeding are implemented and verified. Match, WebSocket, prediction, chat, simulator, and cricket functionality remain unchanged and out of scope.

## Implemented features

- Added a Mongoose `User` model with name, normalized email, hidden password hash, immutable `fan|admin` role, timestamps, and a unique email index.
- Added strict Zod schemas for signup and login with unknown-field rejection, normalized email, bounded names, and 8–128 character passwords.
- Added bcrypt password hashing with production cost 12 and comparison on login.
- Added HS256 JWT signing and verification with subject, role, issuer, audience, expiration, and an explicit algorithm allowlist.
- Added `POST /api/auth/signup`, `POST /api/auth/login`, and `GET /api/auth/me`.
- Added reusable `requireAuth` and `requireRole` middleware. Authorization reloads the user from MongoDB so deleted users and stale token roles cannot grant access.
- Added Redis-backed signup and login rate limiting shared across API instances.
- Added a generic login failure and dummy bcrypt comparison for unknown users to reduce response and timing-based account enumeration.
- Added explicit environment-driven admin seeding that refuses to elevate an existing fan account.
- Updated contracts, database documentation, environment examples, and README instructions.

## API behavior

### Signup

Public signup accepts only `name`, `email`, and `password`. It always writes `role:fan`; a supplied `role` field is rejected. Successful signup returns `201` with `{token,user}`. The unique MongoDB index is the final authority for sequential and concurrent duplicates, which return `409 EMAIL_IN_USE`.

### Login

Successful login returns `200` with the same `{token,user}` shape. Wrong-password and nonexistent-user attempts return the identical `401 INVALID_CREDENTIALS` body. Both paths execute a bcrypt comparison.

### Current user

`GET /api/auth/me` requires an exact Bearer header, verifies the signature, expiration, issuer, audience, and HS256 algorithm, reloads the user, and returns `{user}`. Missing authentication returns `AUTH_REQUIRED`; invalid or expired authentication returns `INVALID_TOKEN`.

## Files created or modified

- User model and repository under `server/src/models` and `server/src/repositories`
- Auth validator, service, controller, router, password service, and JWT service
- Authentication, role, validation, and rate-limit middleware
- API dependency wiring and startup configuration
- Environment examples and validation
- `server/scripts/seed-admin.js`
- Auth integration, JWT security, and environment tests
- `docs/API_CONTRACT.md`, `docs/DATABASE_DESIGN.md`, `README.md`
- Server dependencies and lockfile

## Architecture decisions

- Controllers translate HTTP only; the auth service owns credential workflows and public serialization.
- Repositories accept explicit fields rather than request objects, preventing mass assignment.
- `passwordHash` uses Mongoose `select:false` and is selected explicitly only for credential verification.
- Public responses are built through a single allowlist serializer containing only id, name, email, and role.
- Role enforcement uses the MongoDB user loaded for the request rather than trusting the JWT role claim alone.
- The simulator endpoint was not introduced. `requireRole('admin')` is implemented and tested for use when that endpoint is added.
- Rate-limit counters are stored in Redis with distinct signup/login prefixes. Signup allows 10 attempts per 15 minutes; login allows 5 attempts per 15 minutes per client key.
- Admin creation is separate from public signup and takes `ADMIN_NAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` only from the environment.

## Test coverage

Automated coverage includes:

- Successful signup with email normalization and `fan` role.
- Successful login and authenticated `/me` access.
- Identical invalid-credential responses for wrong passwords and missing users.
- Sequential duplicate normalized email.
- Two concurrent duplicate signups with exactly one success and one database conflict.
- Invalid name, email, and password inputs.
- Attempted public role escalation.
- Missing, malformed/invalid, and expired tokens.
- Rejection of a JWT using an unapproved algorithm.
- Fan denial through the reusable admin guard.
- Password hash omission from API responses and default database queries.
- Environment validation for API JWT requirements.
- Existing health, readiness, request-ID, error, and client shell behavior.

## Commands and actual results

| Command or check                      | Result                                                                                  |
| ------------------------------------- | --------------------------------------------------------------------------------------- |
| `npm install`                         | PASS; bcrypt/JWT/rate-limit dependencies installed                                      |
| `npm test` before final JWT additions | PASS; client 1 and server 21 tests                                                      |
| `npm run test:coverage`               | PASS; client 1 and server 23 tests, 24 total                                            |
| Server coverage                       | 93.83% statements, 88.60% branches, 93.61% functions, 95.10% lines                      |
| Client coverage                       | 100% statements for the current tested shell                                            |
| `npm run lint`                        | PASS                                                                                    |
| `npm run build`                       | PASS; Vite production build, 87 transformed modules                                     |
| `npm audit --audit-level=moderate`    | PASS; 0 vulnerabilities                                                                 |
| Live signup/login/me smoke            | PASS; normalized fan returned, no hash exposed                                          |
| Live Redis-backed limiter             | PASS; attempt statuses ended `401,401,401,401,429` after one preceding successful login |
| Admin seed against `krikbuzz_test`    | PASS; admin created from environment values                                             |
| Graceful shutdown                     | PASS; MongoDB disconnected after SIGINT                                                 |

The first combined final check reported only a Prettier failure for the two newly added test files; application tests, lint, build, and audit passed. Formatting was then applied and the complete final verification was rerun.

## Security considerations

- No password or token is logged. Authorization headers are redacted, and request bodies are not serialized; explicit password redaction paths remain configured defensively.
- Password hashes are bcrypt values and are excluded by schema selection and response allowlisting.
- JWT verification restricts algorithms to HS256 and validates issuer, audience, signature, and expiration.
- JWT secrets are required by the API process and must contain at least 32 characters.
- Login does not reveal account existence in its status, code, message, or bcrypt execution path.
- Public signup cannot assign roles. Admin seeding refuses automatic fan-to-admin promotion.
- Unique index errors are translated without returning MongoDB details.
- Authentication rate limits use Redis, so limits are shared by horizontally scaled API instances.
- Protected authorization reads the current user from MongoDB on every request.

## Concurrency considerations

- Email uniqueness is enforced by MongoDB rather than a check-then-insert sequence.
- The concurrent-signup integration test sent two simultaneous requests and observed exactly one `201`, one `409`, and one stored user.
- Redis rate limiting avoids process-local brute-force counters.
- Admin seeding relies on the same unique index and refuses ambiguous existing fan identities.

## Known limitations

- JWT revocation and refresh tokens are not required in this phase. A deleted user is rejected because protected requests reload the user.
- Rate limiting is currently keyed by the client address and counts successful and failed authentication attempts. Proxy trust must be configured deliberately when a production reverse proxy is introduced.
- Password reset, email verification, account disabling, MFA, and session management are outside the requested scope.
- The admin seed updates credentials for an existing admin but never promotes a fan.
- Public match routes and WebSocket feeds are not implemented yet; the auth middleware is designed to leave those future routes public while protecting predictions, chat submission, and other protected operations.

## Requirement coverage

| Requirement                                      | Status |
| ------------------------------------------------ | ------ |
| User model and unique normalized email           | PASS   |
| Hidden password hash                             | PASS   |
| Signup/login exact token and user shape          | PASS   |
| `/api/auth/me`                                   | PASS   |
| Zod validation and mass-assignment defense       | PASS   |
| Fan-only public signup                           | PASS   |
| Secure bcrypt hashing                            | PASS   |
| JWT signature, expiry, and algorithm enforcement | PASS   |
| `requireAuth` and `requireRole`                  | PASS   |
| Redis-backed brute-force protection              | PASS   |
| Generic invalid login response                   | PASS   |
| Duplicate-email race handling                    | PASS   |
| Environment-driven admin seed                    | PASS   |
| Requested automated test cases                   | PASS   |
| No cricket/simulator implementation              | PASS   |

## Readiness verdict

**PASS for Phase 2.** Stop here until the next phase is approved.
