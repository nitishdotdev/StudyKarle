# Bug registry

Scope: defects with a record in git history (`origin/main`), merged or closed PRs (REST listing of closed PRs, 2026-12-01), `docs/ai-memory/KNOWN_ISSUES.md` (RESOLVED section), and `docs/ai-memory/HANDOFF.md`. Entries without such a record are not listed. Coverage is claimed only where a named test exists at this head.

Verification status values:
- **test present, passing**: the named test exists at this head and passes in `cd server && npm test` (432 run, 429 pass, 3 todo, 0 fail; run on 2026-12-02).
- **partial**: a test exists but does not assert the defect's failure mode.
- **no regression test**: a fix is recorded but no test was found for it.
- **open counterexample**: a property test reproduces the defect at this head; it is recorded as a todo and not fixed.

Where a commit body is empty, the symptom is taken from the commit subject only and says so.

---

## BR-01: Router-level auth and rate-limit middleware ran more than once

- **Symptom**: commit subject reports "duplicate execution" of router auth and rate-limit middleware (commit body empty).
- **Root cause**: not recorded in the commit body.
- **Component**: `server/src/routes/` (router mounting).
- **Fixing commit / PR**: `cdcb4d4` (merged via PR #38, merge `91ecca1`).
- **Regression test**: `server/test/router-middleware-once.test.js`, "authenticated endpoints execute authenticate and authenticatedActionLimiter exactly once". The file was added by `cdcb4d4`.
- **Invariant**: on an authenticated route, `authenticate` and `authenticatedActionLimiter` each run exactly once per request.
- **Verification status**: test present, passing.

## BR-02: Session check retried HTTP 429 and produced request bursts

- **Symptom**: a persistent Render `hibernate-rate-limited` 429 produced four `GET /api/auth/me` calls on one page load (commit body).
- **Root cause**: the initial session check was wrapped in `withTransientRetry`, which classified HTTP 429 as retryable (commit body).
- **Component**: client session check (`client/src/utils/sessionRetry.js`, `client/src/utils/sessionCheck.js`, `client/src/context/AuthContext.jsx`).
- **Fixing commit / PR**: `e762de0` (merged via PR #16, merge `ec009fa`).
- **Regression tests**: `server/test/session-check.test.mjs`, "a 429 is not retried and is never treated as a logout"; `server/test/session-retry.test.mjs`, "does NOT retry a persistent 429 (no burst)".
- **Invariant**: a 429 is never auto-retried, and a transient failure never clears the session.
- **Verification status**: test present, passing.

## BR-03: Material gate returned 500 for a missing user

- **Symptom**: `authorizeDriveNode` and `authorizeNote` surfaced a TypeError as a 500 (commit body).
- **Root cause**: both read `user.id` for non-admin callers without checking that a user exists (commit body).
- **Component**: `server/src/services/materialGateService.js`.
- **Fixing commit / PR**: `0dac072` (committed directly to `main`; no PR).
- **Regression test**: `server/test/material-gate-auth.test.js`, "authorizeNote rejects a missing user with 401 instead of crashing". The file was added by `0dac072`.
- **Invariant**: a missing user, or a user without an id, is rejected with 401 before any entitlement lookup.
- **Verification status**: test present, passing. The commit reports that four of the new tests failed on the previous code; that was not re-run here.

## BR-04: One auth flow could exhaust another flow's rate-limit budget

- **Symptom**: commit body says one flow could return 429 for another; OTP email provider failures could return 500 and leave `otp_verifications` rows that broke resend.
- **Root cause**: not stated as a single cause in the commit body. The fix splits login, OTP, and `/me` into independent limiter stores and refunds the budget on 5xx.
- **Component**: `server/src/middleware/rateLimiter.js`, `server/src/services/otpService.js`, `server/src/services/emailService.js`.
- **Fixing commit / PR**: `5fd12e6` (committed directly to `main`).
- **Regression tests**: `server/test/auth-rate-limits.test.js`, "5xx failures (DB outage) do not consume the login budget"; "login lockout does not spend the OTP request budget". The 503 mapping of OTP email failures is in `server/test/otp-email.test.js`, not checked here.
- **Invariant**: login, OTP, and `/me` budgets are independent, and a 5xx does not consume the budget.
- **Verification status**: test present, passing (the 503 mapping is not separately claimed).

## BR-05: `/api` rewrite pointed at a suspended backend

- **Symptom**: 503 responses on www.studykarle.me (commit body).
- **Root cause**: the Vercel rewrite targeted the old, suspended Render service (commit body).
- **Component**: `client/vercel.json` (rewrite target).
- **Fixing commit / PR**: `553c35b` (committed directly to `main`).
- **Regression test**: `server/test/vercel-routing.test.js`, "only the production backend is configured". This asserts the current host. It does not assert that the retired host is absent, so coverage is partial.
- **Invariant**: production `/api` traffic reaches only the configured production backend.
- **Verification status**: partial. Later commits changed the backend host; the current host is recorded in `server/test/vercel-routing.test.js`.

## BR-06: Fuzzy-match loop bounds introduced an unsound window

- **Symptom**: CodeQL flagged a user-controlled loop bound in the fuzzy ranking Levenshtein (`97cbeca`, `66cf4be`).
- **Root cause of the defect**: the fix limited comparison to the first 48 characters of each string. A pair that agrees on that prefix can be labelled `fuzzy` with a true edit distance above the budget.
- **Component**: `server/src/services/searchRanking.js` (`MAX_LEVENSHTEIN_CHARS`, `levenshtein`).
- **Fixing commit / PR**: `97cbeca`, `66cf4be` (committed directly to `main`).
- **Regression test**: `server/test/search-ranking.test.js`, "fuzzy ranking stays bounded for long titles and queries" (by its name, a bounding check; its body was not reviewed for soundness). The soundness counterexample is in `server/test/search-ranking-property.test.js` as a todo.
- **Invariant**: a hit is labelled `fuzzy` only when its true edit distance is within budget.
- **Verification status**: open counterexample. Minimized input: query `"a"` x 50; title `"b " + "a"x46 + " c"`; true distance 4, budget 3, label `fuzzy` on `main`. A window-based change was tried and reverted: it also downgrades one-edit typos in long names from `fuzzy` (rank 25) to `tokens` (rank 20). Fixing it needs a length-cap decision, since the cap sets the cost of each comparison in the sort. Not fixed in this branch.

## BR-07: Feedback endpoint lacked rate limiting

- **Symptom**: CodeQL "missing rate limiting" on `POST /feedback` (commit subjects `08eb05b`, `79b5ebb`).
- **Root cause**: the limiter was not applied; `08eb05b` places `publicApiLimiter` before authentication.
- **Component**: `server/src/routes/feedbackRoutes.js`.
- **Fixing commit / PR**: `08eb05b`, `79b5ebb` (committed directly to `main`).
- **Regression test**: `server/test/feedback-password-change.test.js`, "anonymous feedback is rate-limited by IP before authentication" (added 2026-12-02). Removing `publicApiLimiter` from the route makes it fail.
- **Invariant**: unauthenticated feedback submissions are rate-limited by IP.
- **Verification status**: test present, passing.

## BR-08: Locked Continue Studying resources exposed to unverified students

- **Symptom**: subjects "Fix Continue Studying visibility for unverified students" (PR #33) and "recommend locked resources without study history" (PR #34).
- **Root cause**: not stated in the commit bodies.
- **Component**: `server/src/services/continueStudyingService.js`; client `Continue Studying` section.
- **Fixing commit / PR**: PR #33 (merge `40c7bfa`); PR #34 (merge `9f17851`); `889f5d4` (committed to `main`).
- **Regression tests**: none active. The tests were in `server/test/continue-studying-http.test.js` and `server/test/continue-studying.test.mjs`, which were removed with the feature (Continue Studying is intentionally not restored). Those files no longer exist, so the names are historical only.
- **Invariant**: a locked resource is listed with its access code and never exposes file bytes.
- **Verification status**: historical tests retired when the feature and API were removed. The remaining material-gate and payment tests still cover protected resource access.

## BR-09: Payment bypass paths: student download, share promotion, reject-approved

- **Symptom**: commit `facc7f1` restricts payments to students and blocks student downloads. Commit `02abe12` closes a share-to-download promotion and a reject-approved bypass ("so approved entitlement cannot be flipped").
- **Root cause**: not stated in the commit bodies beyond the descriptions above.
- **Component**: payment and entitlement services and routes (payment area; not changed in this branch).
- **Fixing commit / PR**: `facc7f1`, `02abe12` (on `main`); feature PR #23 (merge `925bf43`).
- **Regression tests**: `server/test/payment-http.test.js`, "students cannot download paywalled notes" and "approved student still cannot download protected material"; `server/test/payment-provisioning-postgres.test.js`, "a payment for a non-student cannot be approved" (needs PostgreSQL; not run here).
- **Invariant**: students cannot download protected material or promote a share to download; an approved payment cannot be rejected.
- **Verification status**: test present, passing for the HTTP download cases. The reject-approved and non-student approval cases need PostgreSQL and are not verified in this run.

---

## Counterexamples

OC-02 is in the payment area and is recorded, not changed, per the branch constraints. OC-01 is resolved (see below). See `docs/quality/invariants.md` for invariant status.

- **OC-01, resolved 2026-12-02: zero-padded Year folders are now protected.** The current `yearScopeService.js` accepts `Year 01` and `Y01`, and the former todo is an active regression test. The original record follows.
- **OC-01 original record: zero-padded Year folders were not protected.** `server/src/services/yearScopeService.js` lines 12 to 15 match `year 1` to `year 4` (and variants) only. `classifyYearFolder("Year 01")` returns `null`, and `isProtectedNode({kind:"file", name:"OS.pdf", path:"Year 01/DSA/OS.pdf", ancestors:[{name:"Year 01"},{name:"DSA"}]})` returns `false`. The gate uses this at `server/src/services/materialAccessService.js` line 4 and `server/src/services/materialGateService.js` line 48. Test: `server/test/year-scope-property.test.js`, "zero-padded Year folder names are classified (known gap: todo)".
- **OC-02, checkout signature has non-canonical spellings.** `server/src/services/paymentService.js` lines 195 to 198 decode the base64url signature and compare bytes with `timingSafeEqual`, so the final character's unused padding bits are accepted. The property test found alternates `Z`, `a`, `b` for one token. The token binds a reference and resource and grants no access alone. Test: `server/test/payment-property.test.js`, "the signature has one canonical spelling (known gap: todo)".

## Test-count record

- Baseline on `main` (`67c2e43`): 429 tests, 429 pass.
- 2026-12-02 run on `chore/remove-unused-client-exports`: 432 tests, 429 pass, 3 todo (OC-02 and the two BR-06 items), 0 fail. OC-01 is now an active test. Added this run: `server/test/feedback-password-change.test.js` (6 tests), listed in `server/package.json` `test`.
