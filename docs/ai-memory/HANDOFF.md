# StudyKarle — Session Handoff

> Cross-session state. Incoming agents must verify the SHA with `git log`
> before trusting notes. Source code and CI outrank this file.
> Do not commit, push, or merge solely to keep this file current.

## Phase II qualification

The implementation at `97244cd` passed the Node 22.24.0 and 24.24.0 matrices on identical read-only builds. Each runtime passed 76 tests per browser in pinned Playwright 1.57.0 and 565 server plus 95 release/PostgreSQL checks. Local WebKit used temporary Debian libraries. The signed operator instructions lost in `2288fc0` are restored in [the release guide](../turnstile-deployment.md). No release workflow was edited.

The pinned Worker is labeled for `4b4bfbb`. Two unlabelled Wrangler deployments followed. The current frontend asset sample matches the shared client tree of `4098251` and `c56386e`. This does not prove which SHA built the Worker. Verify deployment provenance, recovery eligibility, current mode and controlled accounts before authorization. Keep the release hold until owner review.

## Catalog search and finder review

Branch `perf/catalog-search-work` started at verified main `c56386e`. Search reuses query tokens and defers secondary-field normalization. The finder reserves space during deferred startup. Repeated visibility-write suppression was tested and dropped because mobile CPU results were mixed. The [public benchmark](../performance/public-benchmark.md) now targets the live UUID folder pages and the catalog's final response URL. The sitemap and canonical URL remain unchanged.

Release hold at inspection. Render reported the base revision live. Cloudflare reported Worker `14f75b32-6b78-41e1-8e0f-78ef183877c3` at 100%, while the pre-enforcement application workflow requires `f6057311-0ce2-4506-a914-b3016bdf24ea`. Recheck both providers and resolve the rollback baseline through authorized review. Do not replace the guard just to pass deployment. Local synthetic database upgrade and restore succeeded, including historical compatibility checks. This does not qualify production recovery or mandatory enforcement.

## Semester access and UPI checkout

- The offer uses the authenticated price and end date. Guests keep the fixed ₹9 display until checkout without an extra request. Rights and support details expand above Continue and above UPI controls. See [checkout verification and rollback](../upi-checkout/README.md). Run the discovery browser suite against local preview with synthetic API fixtures.


## Cloudflare frontend migration (2026-12-28)

- Current main was verified at `617b03170cc3b995b529a536dbe8afe392cf5140` before this migration work. PR #135 adds a fixed-origin Worker proxy, Workers Static Assets config, route tests, preflight/deployment workflows and a runbook. Its first revision passed GitHub CI; a local follow-up adds static asset security/cache headers and narrows Worker-first routes, and still needs to be pushed and validated by CI.
- Local checks: Vite production build and SEO checks passed; 8 Worker routing/proxy tests passed; Wrangler `4.177.0` dry run passed. Browser and PostgreSQL CI passed on the first PR revision; they must rerun on the updated head.
- Cloudflare account `nikusi099.workers.dev` is on Free, shows 0/100,000 Worker requests today, and has no Worker projects. The zone setup page shows 8 staged DNS records; the registrar zone and DNSSEC delegation have not been reconciled.
- The StudyKarle Render workspace currently lists only the production backend. The candidate staging Worker returns 503 for API and backend-rendered SEO paths so it cannot touch production data. A separate staging backend/database/Drive folder is still required for authenticated end-to-end staging tests.
- Deployment is blocked until Cloudflare deployment credentials/authorized GitHub integration are available. Do not put a token in the repository. Keep Vercel and the current DNS records until production Cloudflare routing, DNS, email and smoke tests are verified.
- Do not claim the Cloudflare production migration complete. Continue from the PR and CI result, then resolve the scoped deployment credential and registrar/DNSSEC steps.

---

## Saved and discovery API (2026-12-27)

See [Saved query measurements and regression checks](../performance/saved-discovery.md). Keep the generic material gate's empty-ancestor check intact. Only the request-local database batch may supply a verified empty chain on Saved. Include academic year when classifying legacy notes and keep it out of the serialized list. No remote memory tools were available.

## Search ranking (2026-12-27)

The [local ranking fix](../quality/search-ranking-dec27.md) covers I-017. All 85 local PostgreSQL tests and the synthetic upgrade and restored-copy rehearsals passed on PostgreSQL 16.16. Keep the query validator and ranker limit aligned. Confirm the Render release and migration state before any deployment of main.

## Manual payment review

- The admin attestation is required, but never copy the bank transaction reference into StudyKarle. Verify the receiving bank's posted ₹9 credit before checking the box. Preserve existing student references and duplicate detection. See the [manual reconciliation runbook](../payment-manual-reconciliation.md).
- Release the backend before the checkbox-only frontend; the previous frontend payload remains compatible with the new backend. Do not use live payment records for testing.

## Public search and sign-in transfer checks (2026-12-16)

- Test cold `/explore/search` before and after delayed guest/student/admin session discovery. `/search` and signed-in dashboards are separate routes. Retain the unknown-icon fallback; see [font maintenance](../../client/scripts/icon-subsets.md).
- Check `/login` at 767 and 768 CSS pixels, including resize, password visibility and no form submission. The desktop illustration must not download on mobile. Asset sizes and isolated browser results are not field Web Vitals.

## Academic privacy holds (2026-12-16)

- Use private backend `ACADEMIC_REVIEW_HOLD_IDS` for exact, reversible safety holds, not a public list or catalog-wide ACL change. The hold removes serving, thumbnails, metadata, new quotes, share resolution, search and sitemap eligibility without deleting originals, shares or saves. Existing payment proofs must remain reconcilable.
- Test positive sibling and negative held routes with the isolated PostgreSQL fixture. For live holds record only status, cache policy and containment evidence privately; never fetch or screenshot the held document. Old copies already delivered to readers cannot be recalled.

## Public catalog rendering (2026-12-16)

- The direct document loader verifies the one public metadata request before loading React. If the response is unavailable or not from the API schema, the public HTML remains readable. A structured authority denial clears the snapshot independently of styles. This is progressive enhancement, not a crawler-specific exception. Never include user data in the staged result.

- A successful direct catalog response must stay readable if the later metadata request fails. Keep the API crawler exclusion intact. Test startup with requests both allowed and blocked, then check that real denials/removals and different paths never reuse the initial snapshot.
- No change to file access or payment gates. Do not infer search indexing from an HTTP 200 or a successful local render. Recheck a materially changed page with the live inspection tool.

## Academic sources and privacy (2026-12-16)

- The subject-code finder is a static Year 1 and Year 2 tool, with local-only filtering and no analytics. See [sources and verification](../seo/study-guides.md#aktu-subject-code-finder). The public catalog link must load the standalone document, not the SPA fallback. Verify its canonical URL, single sitemap entry, exact theory/lab mappings and no-JS navigation after release. Do not infer indexing from an HTTP response.

- #85 shipped the reviewed guides at `75b8c63` on both hosts. Preserve their canonical paths and access controls. #84’s [dual-engine operating guide](../seo-growth-operations.md) applies to further work.
- See [the private review input contract and official source references](../seo/study-guides.md). Reporting is offline: no production DB or Google credentials. Keep full records out of git. The university’s v3 resolves the older repeated DSTL logic unit.
- Optional GA4 is limited to six clean public routes and confirmed, consenting guests. No checkout hooks, query strings, files or signed-in pages. Keep Enhanced Measurement, signals and ads personalization off. Test with an intercepted tag, then verify real collection separately. Never count intercepted QA as live events.
- Retain the separate Year 1 draft (#83). Review preserved performance work and free build allowance separately. Do not request indexing for held files or duplicate existing requests.

## Reviewed catalog guides (2026-12-16)

- Candidate on `feat/verified-study-guides`, based on `2695dc0`. See [scope, verification and release checks](../seo/study-guides.md).
- Four file summaries and five catalog guides share one checked source across server HTML and React. No migration or file-access policy change. Preserve the existing COA question-bank pilot, both old redirects and the separate first-year work in #83.
- Do not treat the branch as a production release. Verify CI, hosting allowance, exact deployments and distribution rights before expanding coverage.

## Dead-code cleanup and audit (2026-12-02)

- Local branch `chore/remove-unused-client-exports` from `main` `043ab18`. Not pushed. Removed 58 lines of client code with no references anywhere in the repo: `SUBJECT_COLORS`, four admin subject and PDF-activity wrappers in `adminApi.js`, and two drive-share wrappers in `driveApi.js`.
- Baseline, before and after: server `npm test` 426 tests, 422 pass, 0 fail, 4 todo. Client `npm run build` exits 0 with the same 12 `'use client'` warnings, which already appear on `main`.
- Kept on purpose: payment-area wrappers (`paymentApi.js`, `paymentRedirect.js`, CLAUDE.md boundary); exports that server tests import; `ROLES` in `server/src/config/constants.js` (authorization-adjacent, unreferenced, left for owner review).
- Security pass: route guards checked for every router. No confirmed vulnerability. Suspected I-022 (temporary-password bypass on `/community-submissions` and `/feedback`) was not reproduced: `authenticate` enforces the rule on every guarded route (see I-022).
- Not done: browser verification, because this session has no browser runtime.

## Password reset release follow-up (2026-12-02)

- Recovered the nine supplied commits with `git am` from `043ab18`. A follow-up commit makes reset authorization issuance and redemption use the same per-account lock.
- Token consumption, password replacement, session revocation, and invalidation of remaining reset authorizations and OTPs commit together. The notification runs after commit. The PostgreSQL regression forces a late OTP invalidation failure and verifies that all writes roll back and the same token can be retried.

## Targeted fixes and release prep (2026-12-02)

- Password reset (I-016): reproduced on PostgreSQL (token consumed twice), then fixed with a conditional consume checked before any password write. Regression `server/test/password-reset-concurrency-postgres.test.js` added to the PostgreSQL CI job.
- Search (bounded candidates): reproduced an exact and a prefix match excluded behind 250 earlier-alphabetical matches within the 200-candidate cap. Fixed by ordering exact, then prefix, then the rest in SQL; candidate bounds unchanged. Regression `server/test/search-candidate-order-postgres.test.js`. Measured on 5,001 synthetic rows: median about +0.5 to +1.7 ms, p90 unchanged. Still open: `meta.total` is capped at 200 (true count 2,501 in the test).
- UI: removed duplicate taglines and decorative copy on login, signup and forgot-password; guest topbar Login hidden at `lg` and wider (sidebar keeps Login and Sign Up); admin payments subnav is a segmented control. Payment page unchanged.
- Verified on 2026-12-02: server `npm test` 432 run, 429 pass, 0 fail, 3 todo; PostgreSQL group (11 files) all pass; client build exit 0; browser suite 8/8 pass.
- Not pushed. Push was denied by the auto-mode classifier after explicit approval; no PR or CI run. A patch file is the handoff artifact.

## Continue Studying removal (2026-12-02)

- Owner requested full removal of the Continue Studying dashboard section. Dedicated UI, API, recommendation and recent-open query code and obsolete tests removed. Recently Viewed, PDF reading position, admin activity and existing payment/access behavior are retained. CI verification pending.

## Dashboard history placement (2026-12-02)

- Root guest and student dashboards show Folders and Files before Recently Viewed. Existing guest history is retained; student history is stored separately per account in the current browser. Clear history affects only the current local history, not saved notes or server activity. Continue Studying was later removed.
- File-card clicks and student file metadata loads update the appropriate history. Thumbnail rendering and access routes are unchanged. Browser regressions added; CI pending.

## Guest card thumbnail parity (2026-12-02)

- Owner explicitly requested real Drive thumbnails and removal of the visible Resource details links on guest cards, matching student listings. This supersedes the placeholder-only UI decision below.
- Guest thumbnail endpoint now uses the same cached thumbnail service as students, checks configured-library membership, accepts raster image signatures only, and falls back to the built-in placeholder. PDF preview/download and payment rules are unchanged. Guest images load lazily; resource SEO routes and sitemap remain intact.
- Added HTTP/DB and browser regression coverage; verify CI before merging. Guest thumbnail images (including any legible first-page text) are intentionally public; full PDF bytes are not.

## Guest folder listing parity (2026-12-02)

- Both nested folder routes render `DriveBrowsePage` with role-specific endpoints and links. Both endpoints already read the same ordered `drive_nodes` mirror; guest folder views no longer apply the root-only year filter.
- Guest catalog JSON is non-cacheable, and guest cards use the existing content-free placeholder as a local SVG instead of requesting it for every file, preserving rate-limit capacity. Paid PDF access is unchanged.
- Added browser and PostgreSQL parity regressions; CI verification pending at handoff.

## Branding refresh (2026-12-02)

- PR #57 adds the owner-approved S-shaped StudyKarle mark in `client/public/studykarle-logo.svg` to public, app and authentication layouts, favicon and organization metadata.
- Synced with main at `ee74dd295`; retains the SEO and performance release and existing social preview. CI must pass on the synchronized head before merge.

## Current state (2026-12-01, supersedes older entries where they conflict)

Verify with `git log` and the GitHub PR list before acting on anything below.

- **PR #47** (public resource discovery, paid file access, community review): **merged** at `dcf3433`. Earlier entries that call it a draft or NO-GO are obsolete.
- **PR #48** (dashboard unification, role-based navigation): merged at `6a78a9f`.
- **PR #49** (original shared payment page restored for guests and unpaid students): merged at `67c2e43`, which is `main` at the time of writing.
- **PR #51** (Dynaura notifications): **closed, deferred, not merged.** Branch `feat/dynaura-notifications` kept. Production `ToastContext` and notifications are unchanged.
- **Open draft PRs for owner review, not merged or deployed:**
  - #50 Phase 1 baseline and audit (docs)
  - #52 fast-check property tests, bug registry, invariant status (tests and docs)
  - #53 Year 01 access-gate fix (access control; owner approval required)
  - #54 SEO metadata alignment, custom 404 page, empty-state consistency
  - #55 Drive and saved-list query reductions; migration startup documentation
  - #56 remove unused `react-dropzone`; lazy-load pdf.js for thumbnails
- **Staging:** not created and not planned, per owner direction. KNOWN_ISSUES I-009 is therefore not being pursued, and hosted Preview API calls to the non-existent staging backend remain broken until the owner decides otherwise.
- **Migrations at startup:** production runs migrations twice per start (`npm run migrate && npm start`, plus `prestart`). Recommended fix is an owner change to the Render start command only. Not changed by this work.
## Phase 1 baseline and audit (2026-12-01)

- Branch `docs/phase1-baseline-audit` from `main` `67c2e43`. Docs only: `docs/baseline-audit.md`.
- Measured: client build passes (JS about 975 KiB raw, CSS about 49 KiB raw); server `npm test` 429/429 in about 15 s; `npm audit --omit=dev` shows 7 moderate (server) and 2 moderate (client).
- Not measured: Core Web Vitals, API latency, DB query counts, Drive call counts, Render cold start. These need a live or staging environment (see KNOWN_ISSUES I-009).
- Candidates for later phases: `react-dropzone` appears unused; migrations run twice if the Render start command is `npm run migrate && npm start` (Render setting unverified, owner decision).
- Not done: PR #47 untouched; no auth, payment, schema, or deploy changes.

## Dashboard unification and navigation (2026-12-01)

- One dashboard component (`pages/DashboardPage.jsx`) serves students (drive API at `/dashboard`) and guests (public API at `/explore`, `/explore/f/:nodeId/:slug`). Same grids, cards and load states; only data source and link targets differ.
- Navigation is role-based in `utils/constants.js` (`STUDENT_NAV`, `GUEST_NAV`, `MOBILE_SETTINGS_LINKS`). `My Access` removed from nav only; `/access` route kept.
- `PublicExplorerShell` and `PublicExplorePage` removed. Guest pages use `AppShell`, which is role-aware. `GuestAccessPage` checkout content is unchanged.
- `/settings` is a guest settings page (Help & Support, Login, Sign Up); signed-in users are redirected to `/profile`.
- Offline notice reduced to "You're offline", fixed and non-blocking.
- Decision to confirm with owner: `/community-upload` now requires login (was public).
- Verified locally: client build and `test:seo` pass; server `npm test` 428/428 after `npm ci`; SSR render of nav for guest and student. Not verified: browser/visual checks, screenshots, CI on the branch.

## Route and UI audit (2026-11-27)

- Put course materials before the access offer, trimmed the dashboard and PDF headers, and compacted student search results. Search now tracks URL changes. Mobile admins can navigate to all nine admin pages.
- Verified all 35 routes in an isolated Chrome run with fixture data. Local backend suite passed 389 tests and the frontend build passed eight SEO checks.
- Dependency advisories, search query fan-out, and possible route consolidation need separate review. The screenshot archive and review notes are in the workspace outside the checkout.

## Public course release (2026-11-27)

- PR #40 uses admin-approved course and preview metadata. Course slugs stay attached to the synced folder identity. The initial public catalog is empty.
- Material links resolve behind authentication and inherit the existing viewer and semester entitlement checks. Course and material context survive auth and checkout.
- Production `npm start` runs migrations first. The SQL coverage in CI runs on a dedicated PostgreSQL database after the normal backend suite.

## Current session status

**Last updated**: 2026-11-16
**Updated by**: Copilot (SEO/AEO/GEO implementation)
**Working branch**: current checkout
**Remote memory**: not configured (Layer A only)

---

## High-level objective

Implement a consistent student UI state system: empty, skeleton, error, offline
hint, search recovery, inline form validation, drafts, and session return path.
Safe user-scoped offline note *metadata* cache is in place. Do not claim full
offline PDF/library/search/download (no service worker).

---

## Audit fixes in this session

- User-scoped `localStorage` note metadata cache (`offlineNoteCache.js`): saved
  list + single-note details survive reload; no passwords/tokens/otp; cached vs
  live label. PDFs/search/downloads still need a network.
- PDF reading position persisted per user+note (`pdfPositionStore.js`) and
  restored in `PdfPreview` (authenticated pages only; public shares skipped).
- Session return uses `sessionReturn.js` (in-app paths only; blocks `//`,
  `javascript:`, `/login`).
- `shouldRestoreDraft` keeps local profile drafts across auth redirect and
  refuses to overwrite newer server fields.
- Browser camera/mic/notification permission UX is **N/A** (no such APIs).
  `navigator.share` `NotAllowedError` already falls back to clipboard.

## Verification (2026-11-02, pre-commit)

- `cd server && npm test`: **291 pass, 0 fail**.
- `cd client && npm run build`: **exit 0** (235 modules).
- `git diff --check`: clean.
- Client has no lint or test scripts.
- Browser/manual UI was **not** run: no Chrome/Firefox/`DISPLAY`, no Postgres,
  no `server/.env` or `client/.env`, no process on :5000/:5173/:5432. All six
  requested browser scenarios remain **NOT TESTED**. Do not treat helper-unit
  tests as live UI evidence.
- `origin/main` advanced to `bc93286` (login activity PR #25). This branch
  rebases onto that commit before push.

## Immediate next steps

1. Owner reviews the student UX PR. Do not merge without explicit approval.
2. Browser-verify the six scenarios if a real browser + DB + `.env` exist.
3. Login PR deploy still needs `cd server && npm run migrate` on target Postgres.

## SEO/AEO/GEO implementation (2026-11-16)

- Added route-specific prerendered HTML for the seven existing public
  informational pages, shared runtime metadata/JSON-LD, canonical URLs, and
  social metadata.
- Added `robots.txt`, `llms.txt`, a 1200x630 `social-preview.png`, Vercel
  route rewrites, private-route `X-Robots-Tag` headers, and a backend sitemap
  containing only public informational URLs.
- The Drive hierarchy remains protected and is intentionally not indexed:
  `drive_nodes` has no approved-public-content flag and its API/file access is
  authenticated and payment/material-gated. Resource-level SEO pages require
  an explicit approved-public data model before implementation.
- Verification: client build passed; backend test suite passed (340 tests);
  sitemap HTTP response returned 200 valid XML; live production curl was
  blocked by DNS resolution in this environment.
- Pre-merge audit tightened `robots.txt` so private UI routes remain crawlable
  for `X-Robots-Tag: noindex`, exposed both `/sitemap.xml` and
  `/seo/sitemap.xml` through Vercel, and replaced the SPA catch-all with
  explicit application-route rewrites so unknown URLs can return genuine 404s.

## SEO production cleanup (2026-11-16)

- Commit `2e65bb2` fixes the About page H1, makes prerender/runtime JSON-LD
  share the stable `studykarle-schema` script, removes the unsupported logo
  property, and removes unverifiable homepage statistics/testimonials.
- Client build passed and generated all seven public pages with one H1 and one
  valid Organization/WebSite/WebPage JSON-LD script each. Backend tests passed
  340/340.
- Production DNS resolution was unavailable, so live noindex headers, 404s,
  metadata, sitemap/robots, and auth/payment/Drive flows remain unverified.

## Private-route noindex cleanup (2026-11-16)

- PR #31 adds client-side `noindex, nofollow` handling to `AuthLayout`,
  marks `/drive/share/*` sensitive, replaces the broad Vercel header matcher
  with explicit exact/wildcard rules, and adds `client/scripts/validate-seo.mjs`.
- Local validation passed: frontend build plus seven-page SEO validator,
  backend tests 340/340, route coverage check, and React Router checks for
  private/share/public robots transitions.
- PR CI initially showed `action_required` with zero jobs; an authorized
  rerun provisioned both jobs and passed. CodeQL and Vercel Preview also pass.
- Preview and production HTTP checks remain unverified because this runtime
  cannot resolve the Vercel or `www.studykarle.me` hostnames. Do not merge or
  declare production readiness until those checks run from a resolvable network.

## Continue Studying audit (2026-11-16)

- PR #28 head `78c8601ac2c05f8426bd0dbeb6487de6e0b3c4cd` replaces the fixed
  50-row activity window with a PostgreSQL window-function query that filters
  existing Drive files and published notes before selecting the latest two
  unique `(resource_type, pdf_id)` resources, ordered by timestamp and ID.
- PDF reading-position keys now include resource type, preventing Drive and
  legacy-note IDs from colliding for the same user. Added regression coverage
  for more than 50 repeated opens and resource-type isolation.
- Local verification: backend tests 359/359, frontend production build plus
  seven-page SEO validator passed, and `git diff --check` passed. PR CI,
  CodeQL, and Vercel Preview checks passed after rerunning CI.
- Preview and production HTTP/browser verification remain **NOT VERIFIED**
  because DNS resolution is unavailable in this runtime. PR #28 is clean and
  open; owner review/merge is still required.

## Continue Studying unverified visibility (2026-11-17)

- PR #33 head `889f5d4aecf6ede808458cae26e83ace8bc4089b` keeps valid recent
  resources visible for students in unpaid, pending, rejected, and expired
  entitlement states. The API continues returning only metadata and access
  flags; locked thumbnails do not fetch PDF bytes.
- Locked cards now navigate through the existing Drive/note viewer routes so
  backend authorization performs the established redirect to `/access`.
- Verification: backend tests 360/360, targeted Continue Studying tests 19/19,
  frontend build plus SEO validator passed, and `git diff --check` passed.
  Preview deployment matches the exact head. Browser verification was
  attempted but blocked by DNS/client network restrictions; production remains
  **NOT VERIFIED**.

## Continue Studying recommendation fallback (2026-11-17)

- Follow-up PR #34 is based on merged PR #33/main. Implementation commit:
  `5cfe2e3c337fd4ba02779c7a6e5c669de7c078b8`.
- `continueStudyingService` now preserves genuine latest-two history first,
  then falls back only for unapproved students with no valid history to a
  bounded `drive_nodes` PDF query scoped by the shared Year 1/Year 2
  classification. Candidates are ordered by preferred profile year when
  available, then `modified_time DESC NULLS LAST`, `created_time DESC NULLS
  LAST`, and `drive_id`.
- Recommendations are authorized through `materialGate`, return only safe
  metadata with `source: recommendation`, and never create `pdf_opened`
  activity. Approved students receive no locked fallback. The frontend clears
  and refetches by authenticated user ID and labels recommendations
  “Recently updated”.
- Validation: backend tests 363/363, targeted Continue Studying tests 22/22,
  frontend build plus SEO validator passed, and `git diff --check` passed.
  PR #34 CI, CodeQL, and Vercel Preview checks passed. Preview/browser account
  verification remains **NOT VERIFIED** because the browser returned
  `ERR_BLOCKED_BY_CLIENT` and direct DNS/HTTP access was unavailable.

---

*Verify `git log -1` and `git status` before acting.*

## PR #47 continuation (2026-11-30)

- Resumed the remote feature branch from `f0ed4fc`. See the root implementation ledger for the exact scope and CI evidence.
- Committed stale-session handling for community submissions, scheduled quarantine retention, resource HTML and the Semester 3/4 sitemap, plus isolated CI coverage for PostgreSQL recovery and browser flows. Updated guest checkout to show UPI payment details before collecting contact information and proof.
- Hosted end-to-end tests still need a staging backend, database and Drive folder. The current `client/vercel.json` no longer proxies Preview API calls to production; non-production `/api` traffic goes to `studykarle-staging-backend.onrender.com`, which does not exist yet (KNOWN_ISSUES I-009). Hosted Preview API calls fail until staging is provisioned.
- Head `d6146d1` had CI run 46411681077 and PR #47 run 46411670960 succeed, and local `cd server && npm test` gave 411 pass, 0 fail. **Correction:** PR #47 was later merged at `dcf3433`. The NO-GO verdict and the draft status above are historical only. Release order, rollback and gates in `docs/pr47-release-runbook.md` are kept for reference.
- Session note: the ai-memory MCP tools (`memory_handoff_list`, `memory_briefing`, `memory_query`, `memory_handoff_begin`) were not available in this session. This file and KNOWN_ISSUES.md were read and updated directly (Layer A).

## AKTU organic discovery

- The production baseline on 2026-12-02 returned 329 sitemap URLs. The two Semester 3/4 and three priority subject folder URLs kept their canonicals. This branch adds editorial resource descriptions, subject codes, a public practice guide and plain-language access steps.
- The Google and Bing research limitations, deployment and account configuration, measurement definitions and AI prompt set are in [Organic discovery](../seo/organic-discovery.md). IndexNow and GA4 are optional build configuration. GA4 requires opt-in and a production stream with Enhanced Measurement disabled. A proof submission is a lead milestone.
- The remote ai-memory methods were unavailable in this session. The repository handoff records the findings directly.

- Follow-up on PR #64 adds crawlable subject and paper links for maths, first-year engineering subjects, M4, COA, DS and DSTL. It makes reviewed, populated first-year folders indexable on their own and includes an original mini-project brief. The Google and Bing properties were readable through their connected accounts, with sparse query data.

- The standalone AKTU Study Guide was retired. Its old URL should return 404 and stay out of the sitemap. Subject and PYQ metadata, catalog indexing rules, access instructions, and optional analytics remain in use.

## Year 2 catalog discovery (2026-12-03)

- GitHub `main`, Vercel production and Render production matched the PR #66 merge at the start of this work. The live sitemap had 339 canonical entries, including both semesters and ten Year 2 subjects. The Year 2 parent still had `noindex, nofollow`. The retired guide returned 404.
- The Year 2 parent is now eligible in source only when the reviewed folder is populated at the library root. The six subject metadata updates use live catalog listings and verified AKTU course codes. The existing SSR listings, API metadata, and paid access flow supply the content and navigation.
- The Search Console reporting connector showed the canonical sitemap processed with 339 discovered entries and zero errors or warnings before this release. Vercel has a production IndexNow key. The live portals require a signed-in browser for changes and individual URL inspection.
- Vercel Preview routing continues to exclude the production backend. Render lists a standalone staging service, so older references to staging being absent should be treated as historical. Vercel does not route Preview API or catalog requests there.

## Competitive catalog refinement (2026-12-03)

- Continued PR #68 from `6ee634f` on `feat/catalog-search-intent-refinement`. Explore links to the two curated first-year semester groups, and three reviewed subject folders gain scoped eligibility. Semester links use full names and course codes. Repeated file names carry the reviewed subject context, and resource details explain protected access.
- Public search and the sitemap share the configured-library traversal. Public detail JSON uses the same library membership check as SEO HTML and thumbnails. Isolated database regressions cover detached and deleted records, different subjects with the same filename and sitemap eligibility.
- Analytics accepts consented guest visits on the fixed set of public landing routes. The production Vercel project listed an IndexNow key without GA4 or Clarity configuration. The test verifies that acquisition events and guest payment-proof milestones omit private inputs.
- The organic discovery document records competing pages, current keyword targets, mobile lab baselines and verified Gemini and Perplexity samples. Remote ai-memory tools were unavailable and this handoff uses repository documentation.
- PR #68 went live on `84dcd7062453b4c2fd51f8c444b9181709f3efc2`. The immediately pre-release sitemap had 341 unique URLs. The release added only Electrical Engineering, EVS and Soft Skills, yielding 344. IndexNow accepted a separate 10-URL update with HTTP 200.
- Post-release Chromium traced a repeatable Year 2 layout shift to stylesheet timing and fallback icon widths. The follow-up waits for catalog styles before React starts and reserves icon space. See the organic discovery document for the before-release trace and the browser regression.

### Protected PDF thumbnail pilot (draft)
A disabled-by-default private Drive WebP lane reuses the existing Drive
credential and authorization. No catalogs/assets were migrated. See
[the pilot runbook](../protected-thumbnail-pilot.md) for receipt/ACL checks,
release prerequisites, and rollback. Do not activate or delete legacy bytes
without authorization and verified target state.

## Release evidence, 27 December 2026

Both StudyKarle domains and Render served 838d45c at inspection time. The unassigned c76a674 build must not be treated as live. The observed Neon ledger already has the four newer migrations. Verify actual service binding and a current provider recovery point before changing deployment. See [restart risk](../performance/server-startup.md) and [combined verification](../quality/phase2-verification.md). No production changes were made.

## Approved PDF thumbnails
At d4fff3e2, the public listing advertised 204 of 989 listed PDFs. Only 61 of the 301 current PDF cache entries matched advertised resources. A white page passed WebP decode on Electrical. Check actual pixels and response types separately. The owner path now rechecks the version receipt and provider metadata before isolated raster conversion, then tries a provider thumbnail before reserving PDF bytes. Existing full-document gates still apply. Do not infer public clearance from cache presence. Recheck live results after rollout.
