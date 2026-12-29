# Turnstile deployment notes

The local implementation requires Cloudflare Siteverify on sensitive auth operations. It does not protect ordinary browsing, resources, API reads, OAuth redirects, webhooks, or health checks.

## Required configuration

1. Create one free Turnstile widget in the Cloudflare account, with hostnames `studykarle.me` and `www.studykarle.me`.
2. Add its public site key as GitHub Actions repository variable `TURNSTILE_SITE_KEY`. The Cloudflare production build requires this variable and stops before deployment if it is absent.
3. Add the widget secret as Render environment variable `TURNSTILE_SECRET_KEY` on service `srv-dcp0bl4s728c73akfsr0` in workspace `tea-dcovmjsipgvc73912cl0`. Never put the secret in GitHub, the repository, a client variable, or a workflow log.
4. Follow the mandatory release gates below. Key presence and login against an older backend cannot prove Siteverify compatibility.

## Mandatory production authorization

Block activation on any missing, failed or stale check. Record UTC times, operator, Worker version, Render SHA and deploy ID, configuration revision and sanitized outcomes. Invalidate evidence after any relevant change. Never record tokens, cookies, OTPs or secrets.

1. Freeze parallel releases. Compare the fallback SHA with the candidate for schema, request contracts, CSRF, rate limits, password hashing, sessions, permissions and Google callback compatibility. Confirm the previous Worker version and current environment are recoverable.
2. Before any global dependency, use a restricted test-account canary with the real production widget, same secret and candidate verifier. If unavailable, hold rollout. Require Siteverify success with exact hostname and action for each protected action. Verify fresh password login and authenticated resource access. A widget checkmark alone is insufficient.
3. Require missing, invalid, duplicate, expired, wrong-action and wrong-host tokens to fail before mutations. Simulate provider failure in isolation and require a temporary error. Never break the production secret for a test.
4. Exercise authorized registration, OTP request, resend and verification, recovery and reset, Google callback, existing session reload, entitlements and protected access. Limit OTPs to required tests. No real payments.
5. Promote only after sign-off on all evidence. Immediately repeat production smoke tests, inspect provider errors and stop on any regression.

## P0 recovery

On a confirmed secret rejection or blocked genuine login, freeze releases. If immediate correction cannot be verified, deploy the compatible previous backend SHA via Render specific commit with current environment. Preserve OAuth callback and signing keys. Verify live SHA and actual password login. If the UI still blocks access, restore the verified compatible previous Worker and retest. Repeat all regressions and retain the hold until canary gates pass. Never add a permanent bypass.

The server defaults to the two production hostnames and fails closed with a temporary error when its secret is missing or Cloudflare verification is unavailable. Siteverify tokens are single-use and short-lived; the server additionally checks successful verification, exact action, and the allowed hostname. The UI renders the widget only on login, signup OTP request/resend, and password-recovery request/resend forms, with an accessible retry message.

Local development bypasses mandatory verification unless a server secret is configured. Production deployment must not proceed until both keys are present in their respective services.
