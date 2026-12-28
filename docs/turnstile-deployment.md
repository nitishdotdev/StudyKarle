# Turnstile deployment notes

The local implementation requires Cloudflare Siteverify on sensitive auth operations. It does not protect ordinary browsing, resources, API reads, OAuth redirects, webhooks, or health checks.

## Required configuration

1. Create one free Turnstile widget in the Cloudflare account, with hostnames `studykarle.me` and `www.studykarle.me`.
2. Add its public site key as GitHub Actions repository variable `TURNSTILE_SITE_KEY`. The Cloudflare production build requires this variable and stops before deployment if it is absent.
3. Add the widget secret as Render environment variable `TURNSTILE_SECRET_KEY` on service `srv-dcp0bl4s728c73akfsr0` in workspace `tea-dcovmjsipgvc73912cl0`. Never put the secret in GitHub, the repository, a client variable, or a workflow log.
4. Deploy the keyed frontend first against the previous backend. Verify the Worker forwards the token header and a fresh browser can authenticate. Then deploy the keyed backend. Older tabs must reload. For rollback restore the prior Render revision first, verify login, then restore the previous Worker version. Verify a valid token, missing token, wrong action/hostname, duplicate token, and provider outage before declaring auth operational.

The server defaults to the two production hostnames and fails closed with a temporary error when its secret is missing or Cloudflare verification is unavailable. Siteverify tokens are single-use and short-lived; the server additionally checks successful verification, exact action, and the allowed hostname. The UI renders the widget only on login, signup OTP request/resend, and password-recovery request/resend forms, with an accessible retry message.

Local development bypasses mandatory verification unless a server secret is configured. Production deployment must not proceed until both keys are present in their respective services.
