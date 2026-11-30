# StudyKarle implementation status

[Draft PR #47](https://github.com/nitishdotdev/StudyKarle/pull/47) tracks `feat/public-dashboard-resource-discovery`. All four academic years are freely browsable. Protected file access requires a valid paid entitlement. Public browsing does not show payment prompts, prices or lock indicators.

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
| Semester 3 and 4 sitemap | Implemented, reviewed and tested with PostgreSQL fixtures | Dynamic XML covers the mirrored semester, subject, unit and individual file pages. Tests cover distinct canonical URLs for duplicate names, last-modified dates and removal after deletion. Actual staging inventory remains unverified. |
| PostgreSQL migration and recovery | Verified in isolated CI | Fresh migrations, historical-data upgrade, repeat migration and restore of a pre-upgrade PostgreSQL dump into a separate database passed. No live backup was used. |
| Vercel Preview and browser | Preview build and read-only route and asset smoke verified. Three synthetic Chromium tests passed. | Vercel served the browse page, the Community Upload shell and resource app entry on Preview builds that match the verified implementation. Preview API rewrites use the production Render backend. End-to-end tests against hosted services require an isolated backend. |
| Comprehensive regression, security and PR docs | Verified on the last code commit | 403 backend tests, 18 PostgreSQL integration tests, three Chromium tests, the frontend build, eight static SEO pages and CodeQL passed. See [CI run 110](https://github.com/nitishdotdev/StudyKarle/actions/runs/46404625780) for the last code commit, `5130ef4`. |

## External release blockers

- Connect a staging Render backend to isolated PostgreSQL and synthetic Google Drive storage, with a separate review folder. Run hosted browser checks for checkout proof submission, manual approval, credential delivery and replacement, and entitled file preview.
- Verify the real Drive review folder is outside the academic library, has no public or domain-wide access, and supports administrator download and scheduled cleanup. Check that approved uploads and moved files are preserved.
- Validate canonical resource routing and actual Semester 3 and 4 sitemap entries through the hosted frontend and matching backend. The canonical hostname rewrites require the backend resource HTML routes before activation.
- Verify the migration and recovery procedure against a sanitized production-like staging snapshot before an approved release. Synthetic backup and restore has been verified in CI.
