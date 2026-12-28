# StudyKarle Cloudflare frontend migration

## Architecture

- Vite builds the existing React application and SEO-prerendered output into `client/dist`.
- `client/worker/index.js` proxies only the reviewed API and SEO paths to the fixed Render origin `https://studykarle-backend-4ppc.onrender.com`.
- Cloudflare Workers Static Assets serves matching files before Worker code. Worker-first paths are limited to `/api`, sitemap aliases, `/academic/*`, `/explore/f/*`, `/resource/*`, and `/robots.txt`. Static pages receive their private `noindex` and security headers from the Workers `_headers` file without invoking Worker code.
- Content-hashed Vite files under `/assets/*` get a one-year immutable browser cache. Workers.dev responses carry `X-Robots-Tag: noindex, nofollow` and their robots route disallows crawling.
- API query strings, methods, bodies, authorization, cookies, range headers, status, content type and streaming response bodies are carried through. API responses receive `private, no-store`.
- No runtime secrets or API credentials are embedded in the frontend bundle.

## Local checks

```sh
cd client
npm ci
VITE_API_URL=/api npm run build
npm run cf:check
node --test worker/index.test.mjs
```

## Staging and production deployment

The manually dispatched `Cloudflare Workers deployment` workflow deploys either `studykarle-frontend-staging` or `studykarle-frontend` to `workers.dev`. It requires repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`, with a token scoped to Workers Scripts edit and account read for the StudyKarle Cloudflare account. Do not put credentials in repository files or Vite variables.

The only Render web service currently present in the StudyKarle workspace is production. Therefore the staging Worker deliberately returns a non-cacheable `503` for all API and backend-rendered SEO routes; it cannot reach production users, auth, payments, or data. The deployment workflow verifies static routes, the staging robots policy, and that `/api/health` is blocked. Full authenticated browser checks require an isolated staging backend and test account, which do not currently exist.

After deploying the production Worker to its `workers.dev` URL, run the `Render release preflight` workflow with that exact production Worker origin. It verifies the same-origin API contract and public/protected read-only API responses through the Worker. Use a separate authorized test account for browser journeys; never run payment submissions or mutate production payment history.

The production Worker must be deployed to `workers.dev` first. Attach `www.studykarle.me` as its custom domain only after staging checks pass, all DNS records have been reconciled, and the production backend preflight passes. Keep the old Vercel project and deployment available until both hostnames, email DNS, HTTPS, SEO pages and production smoke tests pass. Do not delete it.

## DNS and canonical host

Keep the existing apex-to-`www` canonical behavior. Before changing registrar nameservers, export the complete registrar zone and compare every record with the Cloudflare zone, including MX priorities, SPF, Resend DKIM, DMARC, Google verification, CAA and subdomains. Confirm DNSSEC DS handling with the registrar and Cloudflare before delegation; an outdated DS record can make the domain unreachable. Once Cloudflare reports the zone active, attach `www.studykarle.me` to the Worker and configure the apex redirect at the Cloudflare zone edge. Do not point mail or verification records at the Worker.

## Security and rollback

- Keep the proxy host fixed; do not derive an upstream from a request header, path, or query value.
- Strip caller-provided forwarding metadata and reconstruct forwarding fields from Cloudflare request metadata.
- Keep Cloudflare cache bypass for all `/api/*` routes. Never cache user, payment, or document API responses.
- Sensitive static app routes keep their existing `X-Robots-Tag: noindex, nofollow` values. Workers.dev returns a disallow-all robots file and noindex for worker-served pages.
- Keep file processing, auth hashing, database operations, and payment logic on Render.
- Configure zone-level HTTPS enforcement and the available Free managed WAF rules after the zone is active. Add Turnstile only with a backend-verified token check and a separately reviewed UX; do not add a client-only widget.
- Use Cloudflare Access only for a separately verified administrative surface with an explicit operator policy; do not replace StudyKarle role checks or gate the complete app.
- For rollback, restore the previous Cloudflare Worker deployment in Workers & Pages and restore the exported DNS records or prior nameserver delegation if the frontend fails. Do not treat the old Vercel deployment as a backend rollback.

## Limits

Cloudflare Free Workers shows 100,000 Worker requests per day and 10 ms CPU per invocation in the account plan view. The routing config keeps ordinary matching static files outside the Worker code path. Record real request and CPU use from Cloudflare analytics after deploy; no usage figure can be reported before that deployment.

The Cloudflare Free zone has a 100 MB incoming request body limit. StudyKarle's current backend caps admin file uploads at 25 MiB and community uploads at 20 MiB, with payment proofs capped at 5 MiB. These caps leave room for multipart fields; the Worker forwards request bodies as streams and does not read or buffer them.

Official references: [Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/), [SPA routing](https://developers.cloudflare.com/workers/static-assets/routing/single-page-application/), [static asset headers](https://developers.cloudflare.com/workers/static-assets/headers/), [Wrangler configuration](https://developers.cloudflare.com/workers/wrangler/configuration/), [custom domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/), [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/), and [request limits](https://developers.cloudflare.com/workers/platform/limits/).
