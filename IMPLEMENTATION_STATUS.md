# StudyKarle — Implementation Status Ledger

Authoritative branch: `feat/public-dashboard-resource-discovery` (draft PR #47).
Last pushed commit at time of writing: `7212058`.
Source code and CI outrank this ledger. Update after each meaningful change.

Statuses: NOT STARTED · IN PROGRESS · IMPLEMENTED BUT UNVERIFIED · VERIFIED · FAILED · EXTERNALLY BLOCKED

## Confirmed policy

- All four academic years (folders, semesters, subjects, units, resource listings, search, public metadata) are freely browsable.
- Opening protected PDFs in any year requires valid paid access (₹9 workflow).
- Public browsing shows no premium badges, lock icons, pricing banners or payment prompts.

## Workstreams

| ID | Workstream | Status | Commit | Next action |
|----|------------|--------|--------|-------------|
| 1 | Baseline verification | VERIFIED (server tests 397/397 at `383312a`; client build passed) | — | — |
| 2 | Backend Courses removal | IMPLEMENTED BUT UNVERIFIED (server 396/396 and client build pass locally; CI not readable) | `2191812`, `7212058` (docs) | Verify CI on `7212058` |
| 3 | Public Community Upload | NOT STARTED (reading done) | — | See "Next actionable task" |
| 4 | Public and student dashboards / sidebars | NOT STARTED | — | — |
| 5 | Payment and access-control completion (file-level gating across all years, PostgreSQL concurrency tests) | NOT STARTED | — | — |
| 6 | Administrator credential reissue | NOT STARTED | — | — |
| 7 | Scheduled 90-day retention cleanup (must be wired to a real scheduler) | NOT STARTED | — | — |
| 8 | Resource-level SEO/AEO/GEO and Semester 3/4 sitemap | NOT STARTED | — | — |
| 9 | PostgreSQL migration and recovery verification | NOT STARTED | — | — |
| 10 | Vercel Preview and browser testing | EXTERNALLY BLOCKED for deployment-dependent checks (GitHub API blocked in session) | — | — |
| 11 | Full regression, security review, CI | NOT STARTED | — | — |
| 12 | PR #47 and documentation update | NOT STARTED | — | — |

## Workstream 2 — details

- Source removed: public course routes/controller/service, course analytics service/model, admin course-publication and analytics endpoints, `/seo/courses` pages.
- Kept: `course_*` tables, `source_course_slug` column, historical payment rows, student `course` profile field.
- Redirects: `client/vercel.json` permanently redirects `/courses` and `/courses/*` to `/explore`; SPA route `/courses/:slug` navigates to `/explore`.
- Tests: `server/test/courses-removal.test.js` (new); `payment-http.test.js` checkout attribution test replaced.
- Remaining defect: none known locally; CI result for `7212058` not verified.

## Workstream 3 — findings (no code changed yet)

- Backend `POST /api/community-submissions` already accepts anonymous uploads (`server/src/routes/communityRoutes.js`), validates magic bytes, limits size to 20MB, and stores to `GOOGLE_COMMUNITY_REVIEW_FOLDER_ID` after `assertPrivateReviewFolder`.
- No server tests cover community submissions.
- Client route `/community-upload` is wrapped in `ProtectedRoute` (`client/src/App.jsx`) and must become public.
- The upload page (`client/src/pages/CommunityUploadPage.jsx`) uses `AppShell`, which is the student shell; the public path needs the public navigation.
- Navigation definitions: `client/src/utils/constants.js` (`NAV_ITEMS`), public shell `client/src/components/public/PublicExplorerShell.jsx`.

## Next actionable task

1. Make `/community-upload` public in `client/src/App.jsx`; keep the student dashboard entry point.
2. Add Community Upload to the public sidebar in `PublicExplorerShell.jsx` (Workstream 4 contract).
3. Add `server/test/community-submissions.test.js` covering anonymous upload, authenticated upload, invalid title/file, non-admin denial for admin endpoints, and quarantine folder assertion.

## Remaining defects

- Community submissions have no automated tests.
- Community upload page is protected for anonymous visitors.
- Retention cleanup (Workstream 7) has no scheduler yet.

## External blockers

- GitHub API and Actions results are not readable from this session.
- Vercel Preview, Render, staging database and Drive review folder are not reachable from this session.
