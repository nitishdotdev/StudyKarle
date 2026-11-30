# StudyKarle implementation status

Draft PR [#47](https://github.com/nitishdotdev/StudyKarle/pull/47) tracks `feat/public-dashboard-resource-discovery`. All four years are freely browsable. A valid paid entitlement is required to open protected files. Public browsing does not show payment prompts, prices, or lock indicators.

## Reviewed baseline

GitHub Actions [CI run 102](https://github.com/nitishdotdev/StudyKarle/actions/runs/46374119710) passed at `f0ed4fc`: 401 backend tests, nine PostgreSQL integration tests across three suites, the frontend build, and its SEO validator. CodeQL passed. Vercel built a Preview for this commit. These results apply to that commit and the cases executed.

| Workstream | Status | Evidence and remaining verification |
| --- | --- | --- |
| Courses removal | Tested on baseline | Route-removal regressions ran in the backend suite. |
| Public Community Upload | Reviewed and tested on baseline. Stale-session follow-up implemented and pending CI. | Anonymous and student uploads, quarantine checks, invalid requests and admin download authorization have baseline tests. The follow-up adds revoked and missing-account session cases and preserves mandatory password change. Real Drive review isolation remains a staging release check. |
| Public and student dashboards | Reviewed in source | Both navigation definitions expose Browse Resources and Community Upload. The student sidebar has no Overview or Continue Studying entry. Browser behavior remains unverified. |
| File access and payment concurrency | Tested on baseline | Backend and PostgreSQL suites cover paid access, competing payment decisions, entitlement writes and rollback. End-to-end checkout and file access remain unverified. |
| Administrator credential reissue | Tested on baseline | PostgreSQL suite covers admin-only reissue, expiration, session rotation and mandatory password change. Browser flow remains unverified. |
| Scheduled community retention | Open | Implement bounded, retry-safe deletion and verify scheduling against isolated storage. |
| Resource HTML and Semester 3/4 sitemap | Open | Verify complete database-backed sitemap coverage and add crawlable resource metadata and validation. |
| PostgreSQL migration and recovery | Fresh migration tested on baseline | Upgrade with historical fixtures and recovery rehearsal remain open. |
| Preview and browser | Preview build verified on baseline | Preview API rewrites point to the production backend. Mutating end-to-end tests require an isolated API, PostgreSQL database and Drive fixtures. |
| Regression, security and documentation | Baseline reviewed | Re-run checks on the final head and record release blockers in the PR and handover. |
