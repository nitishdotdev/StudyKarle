# PR #47 release order, gates and rollback

Status: **merged to `main` as PR #47** (merge commit `dcf3433`). The follow-up release is production-only: there is no staging environment, and none is planned. The release PR merges to `main` once mandatory CI checks pass, and the existing Vercel and Render pipelines deploy from there.

## 1. Gates before a production release

All of these must pass on the exact release SHA:

1. Mandatory CI checks pass on the release commit. Older runs do not count.
2. The production build and SEO validation pass, and the backend and PostgreSQL integration suites pass.
3. Read-only checks on the live site confirm the navigation lists, the Community Upload restriction for guests and anonymous requests, the protected-file checkout redirect and the offline notice.
4. The Vercel routing change has been reviewed. For production hosts, routing is unchanged. For non-production hosts, the staging fallback was removed, so Preview API calls fail closed.

## 2. Vercel routing review

- `client/vercel.json`: the five fallback rewrites to `studykarle-staging-backend.onrender.com` were removed. That hostname does not exist, and no staging environment will be created. Production rewrites to `studykarle-backend.onrender.com` are unchanged.
- `server/test/vercel-routing.test.js` asserts that the staging host is not referenced, that no Preview host matches a backend rewrite, and that only the production backend is configured.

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
