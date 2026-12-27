# Invariants

Status vocabulary (one per invariant):
- **formally proven under stated assumptions**: none claimed in this repository.
- **model-checked within stated bounds**: none claimed.
- **enforced by database constraints**: a unique, foreign-key, or not-null constraint in `server/src/db/migrations/`.
- **verified through automated tests**: a named test in `server/test/` passes in its documented suite. Property tests (fast-check, fixed seeds) are evidence over sampled inputs, not proofs.
- **disproved by a counterexample**: a test reproduces a violation at this head.
- **not yet verified**: no test, or only a test that was not run here.

Property tests are sampled checks. They do not prove the invariant holds for all inputs. Postgres-backed tests (`*-postgres.test.js`) are not in the default `npm test` script and require a disposable database. See [December verification](search-ranking-dec27.md) and [Saved regression checks](../performance/saved-discovery.md) for executed suites.

---

## Authentication

| ID | Invariant | Status | Evidence |
|---|---|---|---|
| A-1 | Protected API routes return 401 for unauthenticated requests and run `authenticate` once. | verified through automated tests | `server/test/router-middleware-once.test.js` ("unauthenticated requests to protected routes run authenticate once and return 401") |
| A-2 | A 429, 5xx, or network failure on the session check never clears the client session; only a 401 maps to logout. | verified through automated tests | `server/test/session-check.test.mjs` ("401 maps to logout; transient failures never clear the session"); `server/test/session-retry.test.mjs` |
| A-3 | Login, OTP, and `/me` rate-limit budgets are independent, and a 5xx does not consume the budget. | verified through automated tests | `server/test/auth-rate-limits.test.js` ("5xx failures (DB outage) do not consume the login budget") |
| A-4 | Google OAuth state rejects tampering and expiry, and redirects stay on-site. | verified through automated tests | `server/test/google-auth.test.js` ("state is signed and rejects tampering / expiry"; "safeRedirectPath blocks open redirects") |
| A-5 | A Google sign-up creates a student, never an admin. | verified through automated tests | `server/test/google-auth.test.js` ("Google signup creates a student, never an admin") |
| A-6 | Stored and read-back post-login return paths are same-origin and not auth routes. | verified through automated tests (property, sampled) | `client/src/utils/sessionReturn.js`; `server/test/session-return-property.test.mjs` (4 properties, seed 20261201) |
| A-7 | Session cookie attributes: HttpOnly; production `SameSite=None; Secure; Partitioned`. | not yet verified | Set in source (`server/src/services/tokenService.js`, `server/src/middleware/csrfProtection.js`). No test asserts the attributes (grep of `server/test` for `SameSite`, `Partitioned` found none). Not changed here: auth area. |
| A-8 | The CSRF double-submit token is signed and checked on state-changing requests. | not yet verified | Commit `b5671fa` (enforce signed CSRF double-submit tokens) is in history. A test was not identified in this review. |

## Payments

| ID | Invariant | Status | Evidence |
|---|---|---|---|
| P-1 | A checkout token verifies only for the reference and resource it was issued for. | verified through automated tests (property, sampled) | `server/test/checkout-token.test.js` ("token is rejected for a different reference or resource"); `server/test/payment-property.test.js` |
| P-2 | Changing the token's decoded content invalidates it. | verified through automated tests (property, sampled) | `server/test/payment-property.test.js` ("changing the decoded token content always invalidates the token") |
| P-3 | The signature has exactly one accepted spelling. | disproved by a counterexample | `server/test/payment-property.test.js` todo: alternates `Z`, `a`, `b` verify for one token. See `docs/quality/bug-registry.md` OC-02. `server/src/services/paymentService.js` lines 195 to 198. |
| P-4 | The charged amount is ₹9 regardless of environment overrides. | verified through automated tests (property, sampled) | `server/test/payment-property.test.js` ("the charged amount is ₹9 whatever the environment amount says"); `server/test/payment-config.test.js` |
| P-5 | Each payment reference is unique. | enforced by database constraints | `payment_requests.payment_reference` is `unique` (`server/src/db/migrations/20261021000001_create_semester_payment_tables.js`, line 23) |
| P-6 | Each user has at most one entitlement row. | enforced by database constraints | `semester_access.user_id` is `unique` (same migration, line 66) |
| P-7 | Concurrent approvals of one payment issue one entitlement and one password. | not yet verified | `server/test/payment-provisioning-postgres.test.js` ("concurrent approvals of one payment issue one password and one entitlement"). Requires PostgreSQL; not run. |
| P-8 | Only students can start checkout; non-student payments cannot be approved. | not yet verified | No checkout student-only test found in `server/test/payment-http.test.js`. The non-student approval case is `server/test/payment-provisioning-postgres.test.js` ("a payment for a non-student cannot be approved"), which needs PostgreSQL and was not run. |

## Resource access

| ID | Invariant | Status | Evidence |
|---|---|---|---|
| R-1 | Unpaid, pending, rejected, and expired students cannot preview protected material. | verified through automated tests | `server/test/material-access.test.js`; `server/test/payment-http.test.js` ("unpaid student cannot preview a protected Drive file"; "expired entitlement cannot preview protected material") |
| R-2 | Approved students can preview but not download protected material; share promotion to download is blocked. | verified through automated tests | `server/test/payment-http.test.js` ("approved student still cannot download protected material") |
| R-3 | Admins can download without paying. | verified through automated tests | `server/test/payment-http.test.js` ("admin can preview and download protected material without paying") |
| R-4 | A file under any Year 1 to Year 4 folder (any depth, any case or separator decoration in the documented spellings) is protected. | verified through automated tests (documented spellings only) | `server/test/year-scope-property.test.js` (properties 1 to 3, seed 20261201); `server/test/year-folder-classification.test.js` |
| R-5 | Zero-padded Year folder names (`Year 01`) are protected. | verified through automated tests | `server/test/year-scope-property.test.js` ("zero-padded Year folder names are classified (regression)") and `server/test/year-folder-classification.test.js`. `server/src/services/yearScopeService.js` lines 12 to 15; gate at `server/src/services/materialAccessService.js` line 4 and `server/src/services/materialGateService.js` line 48. Resolved 2026-12-02; see OC-01. |
| R-6 | A missing user is rejected with 401 before any entitlement lookup. | verified through automated tests | `server/test/material-gate-auth.test.js` ("authorizeNote rejects a missing user with 401 instead of crashing") |
| R-7 | Continue Studying is no longer a supported resource listing. | retired — feature and API removed | Dashboard browser regression covers absence for guests and students. |
| R-8 | Search labels a hit `fuzzy` only when its true edit distance is within budget. | verified through automated tests | `server/test/search-ranking-property.test.js` exercises BR-06 at the API limit of 100 characters. See [search evidence](search-ranking-dec27.md). |
| R-9 | Search returns a hit within budget for short inputs (completeness, up to 24 characters). | verified through automated tests (property, sampled) | `server/test/search-ranking-property.test.js` ("short inputs within budget are never left unranked (completeness)") |
| R-10 | Saved computes consistent academic access flags for legacy notes and Drive files. | verified through automated tests | `protected-resource-postgres.test.js` checks one entitlement read per mixed list, reparenting and fresh approval and revocation. |
| R-11 | A batch returns the same ordered ancestors as individual cycle-safe walks. | verified through automated tests | `protected-resource-postgres.test.js` exhausts 64 three-node graphs, each with one absent external root option. This is bounded empirical evidence. |

## Community upload

| ID | Invariant | Status | Evidence |
|---|---|---|---|
| C-1 | An anonymous upload is rejected with 401 before anything is stored. | verified through automated tests | `server/test/community-submissions.test.js` ("anonymous upload is rejected with 401 before anything is stored") |
| C-2 | Non-student authenticated roles are rejected with 403. | verified through automated tests | `server/test/community-submissions.test.js` ("authenticated non-student roles are rejected with 403") |
| C-3 | Invalid titles, missing files, and mismatched media never reach Drive. | verified through automated tests | `server/test/community-submissions.test.js` ("invalid titles, missing files and mismatched media never reach Drive") |
| C-4 | An unsafe review folder fails closed before any file or submission is stored. | verified through automated tests | `server/test/community-submissions.test.js` ("an unsafe review folder fails closed before storing either file or submission") |
| C-5 | Review and download of submissions require administrator authorization. | verified through automated tests | `server/test/community-submissions.test.js` ("review and download require administrator authorization") |
| C-6 | Quarantined submissions do not expose the Drive ID to the uploader. | verified through automated tests | `server/test/community-submissions.test.js` ("student upload stores quarantine metadata without exposing the Drive ID") |
| C-7 | Retention and orphan cleanup of community files. | not yet verified | `server/test/community-retention-postgres.test.js`, `server/test/community-orphan-postgres.test.js`: need PostgreSQL; not run. |
| C-8 | One submission per Drive file. | enforced by database constraints | `community_submissions.drive_file_id` is `unique` (`server/src/db/migrations/20261130000001_public_discovery_and_guest_workflows.js`, line 25) |

## Database consistency

| ID | Invariant | Status | Evidence |
|---|---|---|---|
| D-1 | Each Drive node has a unique `drive_id`; names are not unique. | enforced by database constraints | `drive_nodes.drive_id` is `unique` (`server/src/db/migrations/20260808000001_create_drive_sync_tables.js`, line 8) |
| D-2 | A user saves a given Drive file at most once. | enforced by database constraints | `saved_files` `unique(user_id, drive_id)` (`server/src/db/migrations/20260809000002_create_saved_files.js`, line 20) |
| D-3 | Share tokens are unique. | enforced by database constraints | `drive_shares.token` is `unique` (`server/src/db/migrations/20260810000001_create_drive_shares.js`, line 17) |
| D-4 | Deleting a user cascades to user-owned rows (for example saved notes and view history). | enforced by database constraints | `onDelete('CASCADE')` in `20240101000007_create_saved_notes.js` and `20240101000008_create_view_history.js` |
| D-5 | Entitlement and payment approval writes are atomic (all or nothing). | not yet verified | `server/test/payment-provisioning-postgres.test.js` ("a failed entitlement write rolls back newly provisioned account and payment approval"). Requires PostgreSQL; not run. |

---

## Not covered

- No formal proof or model check exists for any invariant.
- Cookie attributes (A-7) and CSRF enforcement (A-8) have no test in this review.
- Postgres-backed invariants (P-7, P-8 approval case, C-7, D-5) were not run.
- The 11 `npm audit` findings reported by `npm ci` were not reviewed. fast-check adds only `pure-rand` as a runtime dependency; its registry metadata shows no install-time scripts.
