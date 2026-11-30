# StudyKarle implementation handover

Status: **draft / not production-ready**. This document preserves the implementation context for the next coding agent. It is based on the original “StudyKarle — Public Dashboard, Payment Workflow, Community Contributions and SEO/AEO/GEO Implementation” requirements and the later release-blocker requirements. Do not treat any item below as production verified unless explicitly marked verified.

## Authoritative baseline and history (2026-11-30)

- Authoritative source: remote branch `feat/public-dashboard-resource-discovery` (draft PR #47). Source and CI outrank this document.
- Recovered history on GitHub: `fc81966` (original feature implementation), `7242569` (security hardening and handover), then `79b5ebb`, `08eb05b`, `383312a`. References to `4341f3a` and the earlier local handover commit are historical and no longer exist on this branch. Do not attempt to recreate them.
- Access policy (owner-confirmed): all four academic years, including folders, semesters, subjects, units, resource listings, search and public metadata, are freely browsable. Opening protected PDFs in any year requires valid paid access through the ₹9 workflow. Public browsing shows no premium badges, lock icons, pricing banners or payment prompts.
- Courses removal (workstream 2, commit `2191812`): course routes, SEO course pages, admin course-publication/analytics endpoints and attribution logic removed. Historical `course_*` tables and `source_course_slug` columns retained. Obsolete `/courses` URLs redirect permanently to `/explore`.
- Remaining workstreams (3 through 12) are not started. CI results for `2191812` could not be read from this session (GitHub API unavailable); verify CI directly.

## Follow-up status (2026-11-30)

- Year 3 and Year 4 are paywalled at file level (owner-confirmed). Test expectations were updated to match.
- Backend suite: 397/397 locally without a database. PostgreSQL integration tests pass on a freshly migrated local database.
- CodeQL findings addressed locally: feedback route rate limit; guest email check replaced with a linear-time structural check.
- Still open: resource-level SEO pages, Courses backend routes and course-publication admin still exist, community upload is not reachable without login at `/community-upload`, credential reissue, retention cleanup, browser end-to-end verification, production migration rehearsal. Do not merge or deploy from this document alone.

## Repository and branch

- Repository: `nitishdotdev/StudyKarle`
- Working branch: `feat/public-dashboard-resource-discovery`
- Feature base/current committed implementation: `4341f3a`
- Previous base: `f41c564`
- Architecture: React/Vite client, Node/Express server, PostgreSQL/Knex, Google Drive library, Vercel client deployment, Render backend deployment.
- A prior transferable artifact was named `studykarle-release-blocker-work.patch`; preserve it if present, but the source of truth is the committed source tree plus this document.

## Product requirements retained

The requested product flow is: free public academic discovery → file selection → existing ₹9 checkout → manual admin payment verification → account provisioning/entitlement → manual credential delivery → authenticated protected-file access. Public browsing must not require authentication, must not expose PDF contents, and must not show price/premium/lock UI during ordinary browsing. Guest community notes upload is allowed but private and manually reviewed. Authenticated students retain their dashboard, saved notes, reading progress and access controls. Courses are removed from visible navigation. Semester 3 and 4 academic metadata is intended to have stable crawlable pages, canonical metadata, structured data and sitemap coverage without exposing protected files.

The final requested sidebar contracts are:

- Public: Browse Resources, Year 1, Year 2, Year 3, Year 4, Search, Get Access, Help & Support; separator Login, Signup.
- Student: Browse Resources, Search, Saved Notes, Community Upload, Feedback, My Access, Settings; separator Logout.

See the original user request in the conversation for the complete acceptance matrix and non-negotiable security constraints.

## Current implementation status

### Implemented in committed feature work (`4341f3a`)

- Public explorer routes/components, public library metadata/search APIs, resource information pages, guest access/checkout flow and public header/navigation.
- Guest payment proof submission fields and server-side payment workflow extensions.
- Admin payment, community submission and feedback pages/routes/controllers.
- Community upload validation and private review-folder workflow.
- Temporary-password page and password-change route/middleware wiring.
- Student/public route and navigation changes, including Courses removal work in the feature implementation.
- Public discovery migration and environment configuration additions.
- Existing SEO/prerender and `llms.txt` changes included by the feature commit.

### Implemented locally and committed by the handover commit

- Transactional payment approval/account provisioning with payment-row `FOR UPDATE` locking.
- PostgreSQL advisory transaction lock serializing same-email guest approvals.
- Approval-versus-rejection row locking.
- Rejection of payment approval for non-student accounts.
- Temporary-password expiry checks at login and authenticated middleware boundaries.
- Server-enforced mandatory password-change restrictions with a narrow allow-list.
- Password-reset completion clears the temporary-password requirement.
- Fail-closed Google Drive review-folder ancestry, permission, writability and library-isolation validation.

These changes are implemented but not comprehensively verified.

## Remaining implementation

1. Add scheduled 90-day community-upload retention cleanup (persistent storage/Drive and database state must be coordinated).
2. Add secure, administrator-authorized credential reissue with audit logging and no plaintext password persistence/logging.
3. Produce resource-level crawlable initial HTML rather than relying only on the SPA shell/prerender path.
4. Complete actual Semester 3 and Semester 4 subject/unit/resource sitemap coverage, deduplication, last-modified handling and deletion status behavior.
5. Extend SEO validation to resource-level titles, descriptions, H1, canonical, robots, JSON-LD and internal links.

## Changed-file inventory

### Handover commit changes

- `HANDOVER.md`
- `server/src/middleware/authenticate.js`
- `server/src/models/userModel.js`
- `server/src/services/authService.js`
- `server/src/services/communitySubmissionService.js`
- `server/src/services/driveService.js`
- `server/src/services/passwordResetService.js`
- `server/src/services/paymentService.js`

### Prior feature commit (`4341f3a`) changes

The prior commit contains the public-discovery implementation across client and server (53 paths), including `client/src/App.jsx`, public explorer/search/resource pages and APIs, admin payment/community/feedback pages, `client/vercel.json`, `server/.env.example`, migration `server/src/db/migrations/20261130000001_public_discovery_and_guest_workflows.js`, public-library/payment/community services/controllers/routes, auth/password middleware, and related SEO files. Use `git show --stat 4341f3a` for the exact complete list. No unrelated application files were intentionally included.

## Known defects, risks and security concerns

- The new transaction/concurrency paths have not been proven under concurrent PostgreSQL execution. Verify Knex transaction usage, rollback behavior and duplicate entitlement prevention before merge.
- Drive quarantine checks depend on actual Google Drive permissions and ancestry; test with a real private review folder that is outside the public library. Fail-closed behavior is intentional.
- Temporary-password expiry and mandatory-change restrictions require complete auth integration coverage, including direct API requests, refresh/session rotation and password-reset paths.
- Resource-level SEO HTML and sitemap coverage are incomplete. Do not claim indexing readiness.
- Community retention cleanup is not scheduled; uploaded material may remain longer than policy until implemented.
- Credential reissue is not implemented. Do not add an endpoint that returns or logs an existing plaintext password.
- Existing full-suite failures were not all diagnosed; several local failures involved HTTP listener `EPERM` restrictions.
- Do not expose payment screenshots, Drive credentials, direct protected URLs, access tokens or passwords in logs, public metadata, patches or PR comments.

## Environment variable names

Names only (values must be supplied through deployment secrets):

`AUTH_IP_RATE_LIMIT_MAX`, `AUTH_IP_RATE_LIMIT_WINDOW_MS`, `AUTH_RATE_LIMIT_MAX`, `AUTH_RATE_LIMIT_WINDOW_MS`, `CLIENT_URL`, `COMMUNITY_REVIEW_RETENTION_DAYS`, `COMMUNITY_UPLOAD_MAX_BYTES`, `COOKIE_NAME`, `CSRF_SECRET`, `DB_HOST`, `DB_NAME`, `DB_PASSWORD`, `DB_PORT`, `DB_USER`, `DRIVE_SYNC_INTERVAL_MS`, `DRIVE_SYNC_ON_START`, `EMAIL_FROM`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_COMMUNITY_REVIEW_FOLDER_ID`, `GOOGLE_DRIVE_FOLDER_ID`, `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_REDIRECT_URI`, `GOOGLE_REDIRECT_URI`, `GOOGLE_REFRESH_TOKEN`, `JWT_EXPIRES_IN`, `JWT_SECRET`, `NODE_ENV`, `OTP_IP_RATE_LIMIT_MAX`, `OTP_IP_RATE_LIMIT_WINDOW_MS`, `OTP_REQUEST_RATE_LIMIT_MAX`, `OTP_REQUEST_RATE_LIMIT_WINDOW_MS`, `OTP_SECRET`, `PAYMENT_ACCESS_ENDS_AT`, `PAYMENT_PAYEE_NAME`, `PAYMENT_UPI_ID`, `PORT`, `RESEND_API_KEY`, `SENSITIVE_RATE_LIMIT_MAX`, `SENSITIVE_RATE_LIMIT_WINDOW_MS`, `SESSION_RATE_LIMIT_MAX`, `SESSION_RATE_LIMIT_WINDOW_MS`, `TEMPORARY_PASSWORD_EXPIRY_DAYS`, `VITE_API_URL`.

## Tests and verification recorded

- `git diff --check`: passed before this commit.
- Four targeted backend test files: passed (recorded from the preceding implementation session).
- Client production build: passed (recorded from the preceding implementation session).
- Existing eight-page SEO validator: passed; it does **not** validate resource-level SEO.
- Previous complete backend run: 22 test files passed and 12 failed. Several failures involved local HTTP listener `EPERM`; the remaining failures have not been diagnosed.
- No staging payment/access workflow, production deployment, CI run, preview deployment, or real Drive permission isolation has been verified in this environment.

Recommended commands from repository root:

```bash
git diff --check
cd server && npm ci && npm test
cd ../client && npm ci && npm run build
cd ../client && npm run validate:seo   # use the repository's actual validator script if named differently
cd ../server && npm run migrate
```

Run fresh-database and upgrade migrations against disposable PostgreSQL instances. Add/execute concurrency tests for approval/rejection and same-email provisioning. Run browser/staging tests for guest checkout, admin approval, temporary-password login/change and protected PDF denial. Validate sitemap XML, resource HTML metadata and Google Drive quarantine with production-like permissions.

## Recommended implementation order

1. Inspect this branch, migration state and existing CI/deployment settings; never reset or discard the feature commits.
2. Add migration-safe retention cleanup and an admin-only credential reissue flow with audit logging.
3. Complete resource-level server/prerender HTML and Semester 3/4 sitemap/indexing rules.
4. Add focused unit, PostgreSQL integration, concurrency, auth and security tests; diagnose all 12 previously failing backend files.
5. Verify fresh/upgrade migrations and real Drive isolation in staging.
6. Run full client/server checks, CI and preview end-to-end workflows.
7. Only after acceptance criteria pass, request review; do not merge or deploy from this handover.

## Release acceptance criteria

Release is blocked until: all applicable original acceptance criteria pass; protected PDF endpoints reject unauthenticated/unauthorized access; guest payment submissions validate email and proof server-side; payment approval is transactional and duplicate-safe; temporary passwords expire and cannot bypass mandatory change; existing accounts are not duplicated or overwritten; community uploads remain private and admin-downloadable; feedback is private; Semester 3/4 resource metadata has crawlable stable URLs with correct canonical/robots/JSON-LD/sitemap behavior; fresh and upgrade migrations pass; full backend/frontend tests and CI pass; staging payment/access and Drive isolation are verified; and a production deploy is explicitly approved. This branch is not release-ready while any of the remaining implementation or verification items above are open.

## Environment limitations

The local Git proxy was unreachable, so ordinary fetch/push may fail. Local listener restrictions prevented some HTTP-based tests (`EPERM`). Staging credentials/services and production verification were unavailable. If Git push remains impossible, preserve the complete commit/patch artifacts and use the GitHub integration to create/update the draft PR without claiming deployment verification.
