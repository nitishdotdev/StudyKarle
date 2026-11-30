# StudyKarle implementation handover

[Draft PR #47](https://github.com/nitishdotdev/StudyKarle/pull/47) remains on `feat/public-dashboard-resource-discovery` with `main` as its base. Use [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) for the verification ledger and [docs/pr47-release-runbook.md](docs/pr47-release-runbook.md) for release order and rollback. This branch has not been released. Current verdict: **NO-GO**.

## Product behavior

- Public visitors browse all four academic years, folders, subjects, units, search results and resource metadata without a login or payment display during ordinary browsing.
- Opening a protected file sends guests to the ₹9 checkout and unpaid students to My Access. The guest sees the UPI details first, then submits their email and screenshot after paying. A signed reference ties the quote to the selected resource. The payment row is created once, when valid proof and contact details arrive. An administrator reviews the payment evidence, approves the entitlement, and sends first-time credentials manually. Existing accounts retain their credentials.
- New accounts must replace their temporary password. An administrator can reissue expired or lost temporary credentials while the account still requires a password change. Reissue rotates the account session version and records an audit event.
- Public visitors and signed-in students can submit a title and a PDF, JPEG or PNG for private review. Administrators can download the original attachment and organize material manually. Students retain the Browse Resources, Search, Saved Notes, Community Upload, Feedback, My Access and Settings entries, with Logout below them.
- The Courses feature routes and navigation are retired. Historical tables and attribution columns remain available for data continuity.

## Operations and verification

- The API schedules retention when a community review folder is configured. It runs after startup and hourly, processing due records in bounded batches. The default is 90 days after rejection or a deleted status. Approval and review clear the deadline. Before removing a file the worker verifies quarantine and checks its parent and deletion capability. A Drive error leaves the row for retry. Drive 404 is treated as absence from the review account after quarantine validation so a previously completed deletion can be retried after a database failure.
- Public resource HTML routes are `/seo/folder/:id/:slug` and `/seo/resource/:id/:slug`. On `www.studykarle.me`, Vercel maps the canonical browser paths to those backend routes. The HTML includes the frontend build's stable `/resource-app.js` entry. The sitemap uses the configured Drive mirror in PostgreSQL and includes canonical Semester 3 and 4 descendants.
- CI run [46411681077](https://github.com/nitishdotdev/StudyKarle/actions/runs/46411681077) and PR #47 run [46411670960](https://github.com/nitishdotdev/StudyKarle/actions/runs/46411670960) succeeded on the current head `d6146d1`. CI uses a disposable PostgreSQL container and synthetic data. Local backend tests on the same head pass 411 of 411.
- The Vercel configuration now routes non-production `/api` traffic to `studykarle-staging-backend.onrender.com`. That host does not exist yet, so hosted Preview API calls fail until a staging backend is provisioned. Production traffic still goes to the production Render backend.
- Hosted write flows need a separate staging API, PostgreSQL database and review folder. Those resources are not yet provisioned.

## Release handoff

Keep PR #47 in draft. The external checks in [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) must pass, and the owner must approve each of merge, auto-merge and production deployment separately. For a later authorized rollout, deploy the backend before the frontend, confirm that the backend HTML routes work before activating the canonical frontend rewrites, and verify that the deployed checkout, entitlement and Drive isolation match the staging results. The runbook has the full order and rollback steps.
