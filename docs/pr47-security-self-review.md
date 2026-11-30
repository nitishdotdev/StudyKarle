# PR #47 security self-review

**Type: documented self-review. This is not an independent review.** It was performed by the release agent and authorized by the repository owner as a substitute for a separate reviewer, because the requirement comes from project-level instructions (CLAUDE.md) and not from an enforced GitHub or organizational review rule. The owner accepted that substitution in writing. Treat findings below as the author's own assessment.

Branch: `feat/public-dashboard-resource-discovery`. Base: `main`. Review covers the code at `0dac072` plus the changes listed under "Fixes in this review".

## Scope and method

Read the code paths for each area below, traced each control to its enforcement point, and ran the backend suite (unit tests and PostgreSQL tests against a PostgreSQL 16 instance with migrations applied). Did not run hosted browser tests or live production traffic.

## Results by area

**Guest checkout and token refresh.** Checkout issues a signed token bound to reference and resource, and writes no payment row until proof arrives. The token uses a separate signing secret (`CHECKOUT_SIGNING_SECRET`), checked with a timing-safe comparison. Refresh is refused for a reference that already has a payment row, so a consumed reference cannot be reused. *Defect fixed:* refresh reset the issue time on every call, so the 7-day refresh cap never applied and a reference could be kept alive indefinitely. Refresh now keeps the original issue time. Severity low-to-medium: the token grants no access on its own.

**Payment proof and approval.** Guest submit takes a per-reference advisory lock, then per-email and per-UTR locks. Daily and pending caps and duplicate-UTR checks run inside the transaction. The logged-in proof path also checks for duplicate UTRs; the handover note saying it did not is out of date. Approval locks the payment row and creates a student account only when none exists for that email. It refuses an email that belongs to a non-student. Rejection is idempotent. Result: no defects confirmed.

**Public share endpoints.** Tokens come from `crypto.randomBytes`. Expiry and revocation are checked on each request. Public preview is refused for protected files: the node is classified with its ancestors loaded, and the classifier is fail-closed for Year-folder ancestry. Public download is refused. Share creation for protected files is denied, and students cannot create download shares. *Limitations, not fixed:* tokens are stored in plaintext, so a database read exposes live share links (low; hashing requires a migration). Protection depends on Drive folder naming, which the ACL verification below covers.

**Protected PDF access.** Preview and download go through `assertDrivePreview` and `assertDriveDownload`, which apply the same entitlement rules as the gate. Non-admins cannot download protected files. Thumbnails return a placeholder when preview is denied. Metadata is available to any authenticated member by design: names and structure are visible in public browsing.

**Entitlement enforcement.** Entitlement is checked against `ends_at` and `revoked_at` on each request. A revoked entitlement reports no access. Admins bypass by role. Result: no defects confirmed.

**Community upload.** Uploads are sniffed by magic bytes, MIME type must match the sniffed type, and size is capped. The reservation row is written before the Drive upload, and failed uploads are compensated. The review folder is checked to be private and outside the library on every submission. Admin downloads use `attachment` disposition with the sniffed type, so uploads are never served inline. Only admins can list, update or download. Result: no defects confirmed.

**Temporary credentials.** Passwords are 18 random bytes, bcrypt-hashed, and returned once to the admin. No code path logs them. Expiry is enforced in `authenticate`, and `must_change_password` restricts the session to password change. Reissue requires `must_change_password` and revokes existing sessions. The credential-sent route is idempotent and rate-limited. Responses are `no-store`. Result: no defects confirmed.

**Credential reissue.** Covered above. Rate-limited per admin. Audit rows contain no secrets. The approve route has no route-specific limiter (low; it is admin-only and idempotent).

**Session revocation.** Session cookies carry `token_version`, which is checked against the database on every request. Password reset and admin reissue bump it. *Defect fixed:* the ordinary self-service password change did not bump it, so other sessions stayed valid until the 7-day expiry. It now bumps the version, and the current session is re-signed. *Limitation, not fixed:* logout clears the cookie in the browser only. A copied token stays valid until it expires or the version changes. Fixing that needs a server-side session store or a logout-everywhere decision, which is a product choice for the owner.

**Cookie, CORS and CSRF.** Auth cookie: `HttpOnly`, `Secure`, `SameSite=None` and `Partitioned` in production. CORS uses an exact-origin allowlist with credentials, and never `*`. CSRF is double-submit (cookie plus header) on every non-GET under `/api`, and also requires `X-Requested-With`, which forces a CORS preflight for cross-origin requests. The CSRF cookie is `SameSite=None; Secure` in production, and the token is bound to the server secret. Result: no defects confirmed.

**Production API routing (`client/vercel.json`).** Production hosts (`studykarle.me` and `www`) route `/api`, `/seo` and resource paths to the production backend. Every other host falls through to the staging hostname, which does not exist yet, so those requests fail closed. Previews cannot reach production data. Covered by `server/test/vercel-routing.test.js`. Non-production responses carry `noindex, nofollow`. Result: no defects confirmed.

## Fixes in this review

1. `materialGateService`: a missing user or a user without an id is rejected with 401 before any entitlement lookup. Regression tests: `server/test/material-gate-auth.test.js` (four of five fail on the previous code).
2. `authService.changePassword` and `userModel.updatePassword`: the ordinary password change bumps `token_version` and re-signs the current session. Regression test: `server/test/password-change-revocation-postgres.test.js`, added to the CI PostgreSQL step.
3. `paymentService`: checkout refresh keeps the original issue time. Regression tests in `server/test/checkout-token.test.js`.

## Items noted, not changed

- Logout is client-side only (see session revocation).
- Share tokens are stored in plaintext.
- The approve route has no route-specific limiter.
- `denyProtectedShare` says "Protected Year 1 and Year 2", but the classifier protects all academic year folders. The message is wrong; behavior is correct.

## Conclusion

No confirmed critical or high-severity defects remain after the fixes above. The three defects fixed were medium or lower. Remaining items are limitations or hardening, not blockers. This conclusion is the author's self-assessment and has not been checked by an independent reviewer.
