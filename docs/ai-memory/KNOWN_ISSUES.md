# StudyKarle — Known Issues

> Keep confirmed root causes separate from hypotheses.
> Record symptoms, reproduction steps, affected component, attempts, and status.
> Never mark an issue fixed without evidence (CI pass, confirmed in prod, or current source).

---

## RESOLVED issues (kept for historical reference)

### I-001 — Mobile / incognito authentication failure [RESOLVED — current code inspected]

**Symptom (historical)**: Users on mobile browsers or in incognito mode were logged out
or could not log in.

**Affected component**: JWT cookie auth; Vercel `/api` rewrite.

**Current code (verified 2026-10-21)**:
- Auth cookie `studykarle_token` is HttpOnly (`server/src/services/tokenService.js`).
- Production: `SameSite=None; Secure; Partitioned`.
- Non-production: `SameSite=Lax`.
- CSRF cookie uses the same production `none` / non-production `lax` split
  (`server/src/middleware/csrfProtection.js`).
- `client/vercel.json` rewrites `/api/*` to `https://studykarle-backend.onrender.com/api/$1`
  for production hosts. Non-production hosts use the staging fallback (see I-009).

**Correction**: Earlier memory claimed the production fix was `sameSite: lax`.
That does **not** match current production cookie flags.

**Status**: RESOLVED in current source. Do not revert the Vercel rewrite or
cookie flags without an explicit auth review.

---

### I-002 — PDF preview failure on mobile [RESOLVED]

**Symptom**: PDFs failed to render in some mobile browsers.

**Affected component**: Frontend PDF viewer.

**Current code (verified)**: `client/src/components/notes/PdfPreview.jsx` uses
`react-pdf` (`Document` / `Page`) and `pdfjs-dist` 3.11 with worker
`/pdf.worker.min.js`. No iframe in `client/src`.

**Historical cause** (iframe + blob URL) is **not** in this shallow clone;
the current renderer is the evidence that the iframe path is gone.

**Status**: RESOLVED. Do not revert to iframe blob URLs.

---

### I-003 — Drive sync uniqueness [RESOLVED — schema inspected]

**Symptom (historical)**: Drive sync failed when two folders shared a name under
different parents.

**Affected component**: Drive sync; `drive_nodes` / `units`.

**Current schema (verified)**:
- `drive_nodes.drive_id` is unique. `name` is not unique.
- Duplicate names under different parents are allowed.
- `units` dropped constraint `units_subject_id_name_unique` and uses unique
  `drive_folder_id` where present
  (`server/src/db/migrations/20260808000001_create_drive_sync_tables.js`).

**Correction**: Earlier memory claimed uniqueness was `(name, parent_id)`.
That is **not** the current `drive_nodes` schema.

**Status**: RESOLVED in current schema. See `DECISIONS.md` D-001 and D-004.

---

### I-008 — PR #47 backend tests and CodeQL failing [RESOLVED IN CI on `d6146d1`]

**Symptom (historical)**: On `feat/public-dashboard-resource-discovery` at
`ac59a3a` / `7242569`, `cd server && npm test` gave 368 pass and 21 fail out of 389.
PR #47 CI showed `Backend tests (Node 20)` and `CodeQL` failing.

**Causes (confirmed)**:
- Test double: the `config/db.js` stub in `payment-http.test.js` gave `transaction()` a
  non-callable `trx`. Five failures showed `TypeError: trx is not a function`.
- Stale expectations: Year 3 and Year 4 are paywalled (owner-confirmed), so tests that
  expected them to be free were updated. The `/courses` sitemap expectation was updated
  because that route was removed on purpose.
- CodeQL `incomplete URL substring sanitization` alerts (six) in
  `server/test/vercel-routing.test.js` on `9d29245`. Fixed in `d6146d1` by parsing
  destinations with `new URL()` and comparing exact hostnames.

**Evidence (current head `d6146d1`)**:
- CI run [46411681077](https://github.com/nitishdotdev/StudyKarle/actions/runs/46411681077):
  Backend tests (Node 20) and Frontend production build (Node 20) succeeded. The Vercel
  Preview Comments check also succeeded.
- PR #47 run [46411670960](https://github.com/nitishdotdev/StudyKarle/actions/runs/46411670960):
  CodeQL, Analyze (actions) and Analyze (javascript-typescript) succeeded.
- Local: `cd server && npm test` gave 411 pass, 0 fail.

**Status**: RESOLVED on the current head. Reopen this issue if CI fails on a later head.
Older CI runs do not count as evidence for a later commit.

---

## OPEN issues

### Catalog search reporting and attribution (2026-12-03)

- The Search Console reporting connector exposes sitemap discovery counts and query metrics. The trial cannot force a refresh. The Bing reporting connection has the apex property and exposes no URL submission history. Use the authenticated consoles for inspection, post-release sitemap processing and current URL submission state.
- The Vercel project showed no GA4 or Clarity environment settings. Verify an existing GA4 web stream and disable Enhanced Measurement before setting its identifier. Payment proof is a guest milestone. Approved access and refunded revenue require verified records, and acquisition-channel attribution remains unverified.

### I-004 — Remote ai-memory service not yet deployed [BLOCKED — owner action]

**Symptom**: Cross-agent MCP handoffs cannot run. Layer A (`docs/ai-memory/`)
is the only memory that exists in git.

**Affected component**: ai-memory infrastructure (dev tooling only).

**Status**: BLOCKED. See `docs/ai-memory/SETUP.md` owner checklist.

**Next step**: Owner provisions a persistent host, sets `AI_MEMORY_AUTH_TOKEN`
in that host's secret store, and registers the profile **locally** in each
coding environment. Do not commit URL or token. Do not add `server =` to
`.ai-memory.toml`.

---

### I-005 — MonkeyCode uses Layer A only [CONFIRMED in this runtime]

**Date**: 2026-10-21

**Symptom**: MonkeyCode is not in the upstream ai-memory support matrix.

**This runtime (MonkeyCode session on 2026-10-21)**:
1. `AGENTS.md` **is** injected as agent instructions. Confirmed.
2. No `memory_*` MCP tools are available. Confirmed.
3. `ai-memory`, `claude`, and `codex` CLIs are **not** installed. Confirmed.
4. Outbound HTTPS to a memory service URL was **not** tested because no
   remote service is deployed (I-004).

**Fallback**: Read and update `docs/ai-memory/` (Layer A). Never claim a
remote MCP handoff succeeded from MonkeyCode in this environment.

**Next step**: Re-test only after I-004 is done **and** the platform exposes
MCP. Until then, treat MonkeyCode as Layer A only.

---

### I-006 — Duplicate marker files [OPEN]

**Symptom**: Both `.ai-memory.toml` and `ai-memory.toml` exist at the repo
root with the same contents.

**Affected component**: ai-memory marker resolution.

**Fact**: Official docs use `.ai-memory.toml`. The undotted `ai-memory.toml`
is extra. Whether the 2.0.2 CLI also reads the undotted name is
`[UNVERIFIED]` here (CLI not installed).

**Next step**: Keep both files identical until the owner deletes one.
Do not add a `server` key to either.

### I-007 — Public resource SEO boundary [GUARDED IN PR #40]

Public course pages use metadata an admin approved in **Course Publications**. The
initial catalog is empty. Resource previews remain behind the existing library
access policy. Verify the public sitemap after deploying and after approving a
course.

---

### I-009 — Staging backend not provisioned [BLOCKED — owner action]

**Symptom**: No staging Render service, PostgreSQL database or Google Drive review
folder exists. `client/vercel.json` now sends non-production `/api` traffic to
`studykarle-staging-backend.onrender.com`, which does not exist, so hosted Preview
API calls fail. Production hosts still route to `studykarle-backend.onrender.com`.

**Evidence**: The Render workspace lists only production and demo services and no
Render PostgreSQL instance. No Neon or Google Drive connector is available in the
current session. No staging secrets exist.

**Affected component**: Preview deployments; all hosted end-to-end checks for PR #47.

**Status**: BLOCKED. Creating paid resources, or copying production secrets, database
connections or review storage, is not authorized.

**Next step**: Owner creates a staging backend within free-tier allowances (or approves
paid resources explicitly), provides an isolated PostgreSQL database and a separate
Drive review folder, confirms the staging hostname and Preview CORS origins, and sets
secrets in the hosting dashboard. Set `SEO_INDEXABLE=false` on staging.

---

### I-010 — Real Drive isolation and retention unverified [OPEN]

**Symptom**: `server/scripts/verify-library-acl.js` has been written but not run.
Community quarantine, deletion and 90-day retention are tested only with a synthetic
Drive adapter.

**Affected component**: Drive library and review folders; community retention worker.

**Next step**: On staging with isolated credentials, run the script against the library
and review folders. Exit 0 is required. Confirm that approved and moved files are kept
and that scheduled cleanup removes only quarantined, unreferenced files.

---

### I-011 — Routing change needs auth review before merge [OPEN]

**Symptom**: `client/vercel.json` changes `/api`, SEO and resource routing. CLAUDE.md
requires an auth review for Vercel rewrite changes.

**Affected component**: Production and Preview routing; auth cookie path.

**Next step**: Obtain the auth review. The canonical frontend rewrites must not be
activated until the backend HTML routes (`/seo/folder/...`, `/seo/resource/...`,
`/seo/sitemap.xml`) respond on the production backend.

---

### I-012 — Guest checkout hardening gaps [RESOLVED IN SOURCE — pending CI on the release head]

**Was**: guest checkout tokens never expired and were keyed by `JWT_SECRET`; the logged-in
proof path had no UTR duplicate check; the admin mark-sent route had no limiter.

**Evidence of the fix (source, not yet CI-verified on the final head)**:
- Token v2 is a signed payload with reference, resource, issue time and expiry, HMAC-keyed
  by `CHECKOUT_SIGNING_SECRET`. The secret is required in production and must differ from
  `JWT_SECRET`, `CSRF_SECRET` and `OTP_SECRET`. Tests: `test/checkout-token.test.js` (8),
  `test/env-secrets.test.js` (new cases).
- TTL is `GUEST_CHECKOUT_TOKEN_TTL_MINUTES` (default 30, clamped 5–240).
- `POST /api/payments/guest/refresh` reissues a token for the same unsubmitted reference,
  refusing tokens older than 7 days and any reference that already has a payment row.
  Expired submissions return HTTP 410 with `code: CHECKOUT_TOKEN_EXPIRED`; the guest page
  refreshes once and retries. Tests: `test/checkout-refresh-postgres.test.js` (6).
- A reference accepts proof once: the submit transaction locks the reference and rejects
  an existing row with 409.
- The logged-in proof path normalizes the UTR, locks the student's latest payment row, and
  rejects a live duplicate UTR across all students with 409. A concurrent race test
  confirms one winner.
- `CREDENTIAL_DELIVERY_RATE_LIMIT_MAX` (default 30 per hour, per administrator) limits
  reissue and mark-sent. Keyed by administrator account, not IP.

**Limits**: Checkout tokens issued before this release use the old format and are rejected;
guests must reopen the file once. The credential limiter has no HTTP-level test yet.

### I-013 — Public routes do not use opaque identifiers [OPEN — owner approval needed]

**Symptom**: Public folder and resource routes use the existing Drive-derived
identifiers. The protection is the Drive ACL (I-010), not an opaque ID.

**Affected component**: `drive_nodes` schema; public routes.

**Next step**: The planned change adds an additive `drive_nodes` column. That changes the
production schema, so it needs explicit owner approval (CLAUDE.md). Do not implement it
without that approval.

---

### I-014 — Zero-padded Year folders bypassed the access gate [RESOLVED — current source and active regression test]

**Symptom**: a material under a folder named `Year 01`, `Y01` or similar was not treated as academic-year content, so the Year 1-4 entitlement gate did not apply.

**Root cause**: `classifyYearFolder` in `server/src/services/yearScopeService.js` did not accept leading zeros.

**Status**: RESOLVED in current source (verified 2026-12-02). `classifyYearFolder` accepts leading zeros, and `Year 01` through `Year 04` and `Y01` through `Y04` classify to their years. The former todo in `server/test/year-scope-property.test.js` now passes for all four years and is an active regression test. The owner reports PR #53 is merged. GitHub access was unavailable in that session, so the merge was not checked independently. Folders already named this way are now gated, so check real Drive folder names if anything depends on them.

### I-015 — Checkout signature accepts non-canonical base64url [OPEN — payment, owner decision]

**Evidence**: `server/src/services/paymentService.js` (about lines 195-198) accepts alternate base64url spellings of the same token. Recorded as a known-gap test in PR #52. Per owner direction, payment code was not changed here. The token grants no access by itself.

### I-016 — Password-reset token can be consumed twice under concurrency [RESOLVED (2026-12-02, unpushed)]

**Evidence before**: `server/test/password-reset-concurrency-postgres.test.js` reproduced it on PostgreSQL: round 0 reported the token consumed 2 times with both calls fulfilled.

**Fix**: `passwordResetAuthorizationModel.consume` is now a conditional update (`whereNull("consumed_at")` and unexpired), and `passwordResetService.resetPassword` throws `unauthorized` when it changes 0 rows, before any password write. Regression: 15 concurrent rounds, exactly one winner, `token_version` bumped once. The sequential reuse test also passes. The release follow-up places token consumption, the password and session update, and remaining authorization and OTP invalidation in one transaction. The PostgreSQL rollback test verifies retry and post-commit notification.

### I-017 — Search fuzzy-match window and long names [FIXED LOCALLY]

**Evidence**: BR-06 and the two PR #52 counterexamples now run as mandatory checks. See [ranking measurements](../quality/search-ranking-dec27.md). Retain the 100-character query contract or update the bound and boundary tests together.

### I-018 — Client `react-router` advisory (open redirect via backslash) [OPEN — breaking upgrade deferred]

**Evidence**: `npm audit` on the client reports `react-router` and `react-router-dom` 6.x as affected. The fix is a breaking upgrade to 7.x. Reachability is low, because `client/src/utils/sessionReturn.js` rejects backslashes. Deferred by owner direction.

### I-019 — Server `npm audit` moderate advisories (transitive) [OPEN — not reachability-assessed]

**Evidence**: seven moderate advisories on production dependencies, all transitive: `gaxios`, `gcp-metadata`, `googleapis-common`, `glob`, `minimatch`, `rimraf`, `uuid`. Reachability in the Drive path has not been assessed. See `docs/baseline-audit.md`.

### I-020 — Unknown public routes return HTTP 200 [OPEN — routing change needs auth review]

**Evidence**: `/does-not-exist` returns 200 through the SPA rewrite. Prefix rewrites such as `/explore/*` and `/drive/*` return 200 for missing pages. PR #54 documents the proposed fix (a `client/public/404.html` plus explicit routes instead of prefix rewrites) and does not apply it, because `client/vercel.json` changes need an auth review under I-011.

### I-021 — Migrations run twice on production start [OPEN — owner action on Render]

**Evidence**: Render runs `npm run migrate && npm start`, and `server/package.json` `prestart` runs migrations again when `NODE_ENV=production`. PR #55 documents the recommended change: Render start command `npm start` alone. The repo was not changed and Render was not touched.

---

### I-022 — Community upload and feedback skip the temporary-password check [NOT REPRODUCED — not a bypass (2026-12-02)]

**Original suspicion**: `POST /community-submissions` and `POST /feedback` do not list `requirePasswordChange` inline, unlike the other student routers.

**Finding**: `middleware/authenticate.js` enforces the temporary-password rule for every route it guards. A `must_change_password` session gets 403 `PASSWORD_CHANGE_REQUIRED` unless the request is `GET /api/auth/me` or `PATCH /api/users/me/password`. An expired temporary password gets 401. Both routes run `authenticate` first, so neither is a bypass.

**Evidence**: `server/test/feedback-password-change.test.js` sends real HTTP requests with temporary-password, expired-password, settled-password, admin and anonymous sessions. The temporary-password case gets 403 and nothing is stored. Disabling the `authenticate` check makes the new test and the existing community test fail (mutation run, then restored). `server/test/community-submissions.test.js` already covered the community route.

**Status**: No code change. Adding `requirePasswordChange` inline would be redundant defense in depth, so it was not added.

---

### I-023 — Cloudflare production cutover prerequisites [OPEN — migration candidate]

**Evidence (2026-12-28)**: Cloudflare account is on the Free Workers plan and has no existing Worker projects. The zone setup page contains eight staged records, but the registrar's authoritative zone and DNSSEC DS state have not been compared. The Render StudyKarle workspace lists only the production backend. No Cloudflare deployment credential or GitHub build integration is available in this workspace.

**Impact**: Local code and Wrangler dry run do not prove a deployed Worker. Staging cannot safely proxy to production, so its API and backend-rendered SEO routes deliberately return 503. Authenticated staging browser flows, payment/entitlement checks, DNS activation and live usage measurement remain unverified.

**Next step**: Complete the migration PR and CI first. Deploy staging with a narrowly scoped Cloudflare Workers credential and verify the static preview. Provide an isolated staging backend for end-to-end tests. Before domain cutover, reconcile the registrar DNS export and DNSSEC with all eight staged records, attach the production Worker, configure canonical redirect/security rules, and run production smoke tests. Preserve the Vercel project until these checks pass.

*Add new issues above this line with the next sequential ID (I-024, ...).*
*Move resolved issues to the RESOLVED section with evidence.*

## PR #47 hosted verification

The current Vercel configuration sends non-production `/api` traffic to a staging host
that does not exist yet (I-009), so Preview API calls fail. Isolated CI covers checkout
and authorization, retention, migrations, resource SEO and synthetic browser flows on
`d6146d1`. Real Drive quarantine, hosted payment and file testing, and the Drive ACL check
remain release blockers until a separate staging backend is available. See
[IMPLEMENTATION_STATUS.md](../../IMPLEMENTATION_STATUS.md) and
[docs/pr47-release-runbook.md](../pr47-release-runbook.md).
