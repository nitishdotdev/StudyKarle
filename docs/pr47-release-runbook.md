# PR #47 release order, gates and rollback

Status: **NO-GO** for merge, auto-merge or production deployment. PR #47 stays a draft until the owner approves a release after the staging gates below pass. Current verdict and evidence: [IMPLEMENTATION_STATUS.md](../IMPLEMENTATION_STATUS.md).

Head reviewed: `d6146d1c7428fd65218890dade15c259d9972d08`. Re-check the SHA with `git log -1` before acting on this document.

## 1. Gates before any production release

All of these must pass on the exact release SHA:

1. A staging backend exists on Render with its own PostgreSQL database and its own Google Drive review folder. None of these exist yet (see the blocker list in IMPLEMENTATION_STATUS.md).
2. `scripts/verify-library-acl.js` exits 0 against the real library and review folders (exit 1 means findings, exit 2 means it could not verify).
3. Hosted browser checks pass on staging: guest checkout (UPI shown before contact and proof), payment proof submission, manual approval, first-time credential delivery and reissue, entitled PDF preview, community upload, and administrator download.
4. Canonical resource routes and the Semester 3 and 4 sitemap are checked through the hosted frontend and the matching backend.
5. The migration and recovery procedure is rehearsed on a sanitized, production-like snapshot.
6. CI is green on the release SHA. Older CI runs do not count.
7. The owner gives a separate written approval. Passing CI alone does not authorize a release.

## 2. Authorization items that block the rollout

- `client/vercel.json` changes the `/api`, SEO and resource routing. CLAUDE.md requires an auth review before this change is merged or deployed.
- Preview traffic now goes to `studykarle-staging-backend.onrender.com`, a hostname that does not exist yet. Until staging exists, Preview API calls fail. This is intended, because Preview must not write to production, but it means hosted Preview testing cannot run. The owner must confirm the staging hostname and the CORS origins for Preview.

## 3. Deployment order

Backend first, then frontend. The canonical frontend rewrites depend on the backend HTML routes.

1. **Back up production PostgreSQL** before any deploy. Record the backup ID and restore location.
2. **Backend (Render, `studykarle-backend`)**. Migrations run before the server starts (`npm start`). The migration `20261130000001_public_discovery_and_guest_workflows.js` is additive:
   - adds guest and request columns to `payment_requests`;
   - relaxes `payment_requests.user_id` to nullable so guest payments can exist;
   - creates `community_submissions` and `feedback`.

   Confirm `GET /health` returns 200 and the migration log shows success.
3. **Check the backend HTML routes directly** on the Render host before touching the frontend:
   - `/seo/folder/:id/:slug`
   - `/seo/resource/:id/:slug`
   - `/seo/sitemap.xml` must return a valid sitemap that matches the catalog.
4. **Frontend (Vercel production)**. Confirm the production host still routes `/api` to the production backend and that canonical paths reach the backend HTML routes.
5. **Read-only post-deploy checks**: `robots.txt`, the sitemap, one canonical resource page, and `X-Robots-Tag` on a Preview or `*.vercel.app` URL (must be `noindex, nofollow`).

### Environment variables

Set these on each service (values are secrets or owner-only; never commit them):

| Variable | Production | Staging |
| --- | --- | --- |
| `SEO_INDEXABLE` | leave unset (indexable) | `false` |
| `CLIENT_URL` and `CORS_ORIGINS` | production origin | Preview alias origin(s) |
| `GOOGLE_COMMUNITY_REVIEW_FOLDER_ID` | private review folder outside the library | separate staging review folder |
| `COMMUNITY_UPLOAD_RATE_LIMIT_MAX`, `COMMUNITY_UPLOAD_MAX_BYTES`, `COMMUNITY_REVIEW_RETENTION_DAYS` | defaults or owner value | defaults or owner value |
| `GUEST_PAYMENT_DAILY_SUBMISSIONS_PER_EMAIL` (default 5) | default | default |
| `GUEST_PAYMENT_MAX_PENDING_PER_EMAIL` (default 2) | default | default |
| `GUEST_CHECKOUT_RATE_LIMIT_MAX` (default 30 per 15 min per IP) | default | default |
| `GUEST_SUBMIT_RATE_LIMIT_MAX` (default 10 per 15 min per IP) | default | default |
| `TEMPORARY_PASSWORD_EXPIRY_DAYS` | owner value | owner value |

The guest checkout token is an HMAC keyed by `JWT_SECRET`. A dedicated secret is recommended before release, because it avoids sharing a key between session and checkout tokens.

## 4. Rollback

**Frontend.** Promote the previous production deployment in Vercel. This restores the previous `vercel.json`, which routes `/api` to production unconditionally. That is safe for production, but it reintroduces the Preview-to-production routing that finding P0 fixed. Do not use that config for Preview deployments.

**Backend.** Redeploy the previous Render build. The migration's `down` is a no-op, so the schema stays in place. The previous code tolerates the extra columns and tables, with one exception: `payment_requests.user_id` is now nullable. Guest payment rows have a null `user_id`, and old code that assumes a user may fail on them. Before rolling back the backend, query for guest rows:

- If there are none, rolling back the backend is safe.
- If there are any, the owner must review them first. Do not roll back without that review.

**Schema.** Reverting the new tables or the nullable constraint is a manual change for the owner. Restore from the pre-deploy backup only if data is damaged. The restore path has been checked in CI with a synthetic dump only, not against production.

**Drive.** Files already in the private review folder are not removed by a rollback. Quarantined files follow the normal retention schedule.

### Rollback triggers

- `/health` fails or the migration does not complete.
- Any protected PDF, file metadata or review file appears in a public API response, the sitemap or a public HTML page.
- Guest payment approvals or credential delivery fail for real submissions, or a duplicate approval appears.
- Community uploads create files that cannot be reconciled, or approved uploads disappear.
- The sitemap or a canonical resource page returns an error or a non-canonical URL.
