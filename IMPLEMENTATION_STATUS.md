# StudyKarle implementation status

[Draft PR #47](https://github.com/nitishdotdev/StudyKarle/pull/47) tracks `feat/public-dashboard-resource-discovery`. All four academic years are freely browsable. Protected file access requires a valid paid entitlement. Public browsing does not show payment prompts, prices or lock indicators.

**Current verdict: NO-GO** for merge, auto-merge or production deployment. The PR stays a draft. Current head: `d6146d1c7428fd65218890dade15c259d9972d08`. Release order and rollback are in [docs/pr47-release-runbook.md](docs/pr47-release-runbook.md).

## Implementation and evidence

| Workstream | Status | Evidence and limits |
| --- | --- | --- |
| Courses removal | Implemented, reviewed and tested | Regression tests cover retired routes. Historical course-related schema and payment history are preserved. |
| Public Community Upload | Implemented, reviewed and tested | HTTP tests cover anonymous and student submissions, stale sessions, mandatory password changes, validation, quarantine checks and administrator-only attachment downloads. Chromium covers upload from the public mobile menu with intercepted API traffic. |
| Public and student dashboards | Implemented, reviewed and tested | Chromium checks all four public year views, the student sidebar, and file selection leading to checkout or My Access. |
| Payment access and concurrency | Implemented, reviewed and tested | PostgreSQL tests cover concurrent approvals, competing approval and rejection, same-email provisioning and rollback after entitlement failure. HTTP tests cover public metadata and paid gating. Chromium verifies UPI details appear before collecting email and screenshot. PostgreSQL verifies that checkout leaves no payment row until proof is submitted, accepts the submission once, and supports legacy references. |
| Administrator credential reissue | Implemented, reviewed and tested | PostgreSQL-backed HTTP tests cover admin authorization, expiry, session rotation, mandatory password change and audit data without plaintext credentials. |
| 90-day retention | Implemented, reviewed and tested with a synthetic Drive adapter | The API schedules cleanup for rejected or deleted submissions. PostgreSQL tests cover due dates, competing workers, Drive failures and preserved approvals. Real Drive operation remains externally blocked. |
| Resource SEO, AEO and GEO | Implemented, reviewed and tested with PostgreSQL fixtures | Initial HTML contains metadata, one H1, canonical and robots tags, browsable links, breadcrumbs and resource structured data. Checkout remains the file-access entry. |
| Semester 3 and 4 sitemap | Implemented, reviewed and tested with PostgreSQL fixtures | Dynamic XML covers the mirrored semester, subject, unit and individual file pages. Tests cover distinct canonical URLs for duplicate names, last-modified dates and removal after deletion. Empty-catalog responses return a valid sitemap instead of 404. Actual staging inventory remains unverified. |
| PostgreSQL migration and recovery | Verified in isolated CI for the earlier code commit | Fresh migrations, historical-data upgrade, repeat migration and restore of a pre-upgrade PostgreSQL dump into a separate database passed. No live backup was used. This was verified on an earlier commit. The current head's CI run succeeded, but its logs were not reviewed separately for these steps. |
| Vercel Preview and browser | Preview build and read-only smoke verified on an earlier commit. Synthetic Chromium tests pass in CI. | The current `vercel.json` sends non-production `/api` traffic to `studykarle-staging-backend.onrender.com`, which does not exist yet. Hosted Preview API calls therefore fail until a staging backend is provisioned. |
| Comprehensive regression, security and PR docs | Passed on the current head | CI run [46411681077](https://github.com/nitishdotdev/StudyKarle/actions/runs/46411681077) (backend tests, frontend production build, Vercel Preview Comments) and PR #47 run [46411670960](https://github.com/nitishdotdev/StudyKarle/actions/runs/46411670960) (CodeQL, Analyze for actions and JavaScript/TypeScript) succeeded on `d6146d1`. Earlier CI run 110 covered `5130ef4` and is superseded. Local backend tests on `d6146d1` pass 411 of 411. |

## Review findings resolution

These six findings come from the PR #47 code review and fix brief. Status describes the current source. Hosted verification is listed separately.

| Finding | Priority | Status | Fix and evidence | Remaining limit |
| --- | --- | --- | --- | --- |
| Preview reached the production API | P0 | Fixed in source. Hosted check blocked. | `client/vercel.json` now routes backend, SEO and resource paths by host. Production hosts go to the production backend. Other hosts go to the staging hostname. `server/test/vercel-routing.test.js` has 7 tests. 5 of them fail on the old configuration. | No staging backend exists, so Preview API calls fail. An auth review is required before merge (CLAUDE.md). |
| Protected academic resource exposure | P1 | Partly resolved | The public library returns an allowlisted set of fields. Wrong-kind folder or file requests return not found. Protected share links are denied. `protected-resource-postgres` has 4 tests. The Year 3 and 4 leak was investigated and is not present. The misleading helper was renamed. `server/scripts/verify-library-acl.js` checks Drive sharing. | The script has not been run against real Drive. Real folder isolation is unverified. |
| Guest checkout security | P1 | Fixed in source. PostgreSQL tests pass. | Body email and name are rejected with 400. Proof submission requires the signed checkout token. Advisory locks serialize per email and UTR. Per-email daily cap returns 429, pending cap returns 409, and duplicate UTR returns 409. Per-IP limits apply. `payment-provisioning-postgres` has 13 tests. | Checkout tokens do not expire. The HMAC uses `JWT_SECRET`. The logged-in proof path has no UTR duplicate check yet. |
| Canonical SEO routing | P1 | Fixed in source. Hosted check blocked. | Canonical `www` paths rewrite to backend HTML routes. Sitemap pagination no longer returns 404 for an empty catalog. Non-production responses carry `noindex, nofollow`. `resource-seo-postgres` and `seo-noindex` cover these. | The backend HTML routes must be live before the frontend rewrites are activated. Hosted Semester 3 and 4 entries are unverified. |
| Orphaned community uploads | P1 | Fixed in source. PostgreSQL tests pass with a synthetic Drive adapter. | A reservation row is written before upload. A failed upload is compensated by deleting only a quarantined file whose sole parent is the review folder. Reconciliation runs after a one-hour grace period. `community-orphan-postgres` has 6 tests and `community-retention-postgres` has 3. | Real Drive quarantine and deletion are unverified. |
| Credential delivery admin validation and audit | P2 | Fixed. PostgreSQL tests pass. | The request ID is validated. Marking credentials sent is transactional and idempotent. The audit row contains no secrets. The response is `no-store`. | The mark-sent route has no route-specific rate limit. |

CodeQL reported six URL-substring alerts in `server/test/vercel-routing.test.js` on `9d29245`. Commit `d6146d1` parses the hostnames, and CodeQL passes on that head.

## Release blockers

Production release is blocked until each item below passes on the release SHA.

- **Staging backend.** No staging Render service, PostgreSQL database or Drive folder exists. The Render workspace has only production and demo services and no Render PostgreSQL instance. No Neon or Google Drive connector is available in this session. Owner action: create a staging web service and a free-tier PostgreSQL database within existing allowances, or approve paid resources explicitly. Confirm the staging hostname. Set the staging secrets through the hosting dashboard, not in chat.
- **Isolated Drive storage.** The staging review folder must be separate from the academic library and from production review storage. Use an owner-created folder with its own credentials, or a connected Drive integration.
- **Drive isolation check.** Run `server/scripts/verify-library-acl.js` against the real library and review folders. Exit code 0 is required.
- **Hosted browser checks.** Run guest checkout proof submission, manual approval, credential delivery and reissue, entitled PDF preview, community upload and administrator download on staging.
- **Canonical routing and sitemap.** Validate canonical resource routes and actual Semester 3 and 4 sitemap entries through the hosted frontend and the matching backend.
- **Migration rehearsal.** Rehearse the migration and recovery procedure on a sanitized production-like snapshot. The CI restore uses synthetic data only.
- **Auth review.** Obtain the auth review that CLAUDE.md requires for the `vercel.json` routing change.
- **Preview configuration.** The owner must confirm the staging hostname and the CORS origins for Preview aliases before hosted Preview testing can run.
- **Owner approval.** Merge, auto-merge and production deployment each need a separate written approval.
