# Turnstile deployment notes

The local implementation requires Cloudflare Siteverify on sensitive auth operations. It does not protect ordinary browsing, resources, API reads, OAuth redirects, webhooks, or health checks.

## Required configuration

1. Use the existing free Turnstile widget in the Cloudflare account, with hostnames `studykarle.me` and `www.studykarle.me`.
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

## Operator procedure for the signed release gate

Keep Render auto deploy off. Never use Deploy latest while main lacks this gate.
Keep the rollback pair live until a new main SHA qualifies. Never redeploy an
older workflow or change Render build commands to skip the gate.

1. On a trusted isolated workstation use a clean reviewed main checkout with Node
   24 and a supported normal browser. Browser automation is not used for genuine
   production challenges; use Cloudflare test keys only in isolated automated tests. Reserve
   one operator for both platforms. Record the current full Worker version UUID,
   exact backend SHA, OAuth client and non-secret configuration version. Check
   schema and session compatibility. Use a dedicated non-admin test user with
   an existing entitlement. Do not grant one automatically.
2. Pin the same base64 PEM Ed25519 public key AUTH_RELEASE_PUBLIC_KEY on Render
   and in Actions variables. Keep its private counterpart only on the workstation.
   Set TURNSTILE_SITE_KEY and AUTH_CONFIG_VERSION on both, rotate the config version
   after any configuration change. Set AUTH_PREVIOUS_WORKER to the full verified
   fallback UUID in Actions. Use the matching widget secret only in the backend
   and isolated verifier. Never pass credentials on a command line.
3. Confirm real password login, registration and OTP, reset, Google callback,
   cookie flags, reload and rollback readiness. In a private AUTH_REVIEW_FILE outside
   the checkout record revision (full SHA), config, at (epoch milliseconds),
   previousBackend, previousWorker, and boolean password, oauth, otp, reset,
   rollback. These five results are human attestations. A failed or absent check
   blocks signing. Never commit this file.
4. Give only the verifier process RENDER_GIT_COMMIT, GOOGLE_OAUTH_CLIENT_ID,
   GOOGLE_OAUTH_REDIRECT_URI, TURNSTILE_SECRET_KEY, AUTH_RELEASE_PUBLIC_KEY,
   AUTH_CONFIG_VERSION, AUTH_REVIEW_FILE, AUTH_OUTPUT_FILE (new private path),
   AUTH_SIGNING_KEY (base64 PKCS8 PEM), AUTH_TEST_SESSION (short-lived test cookie
   value), AUTH_TEST_USER_ID and AUTH_TEST_NODE_ID (protected file the account can
   preview). Use an isolated secret launcher. Give both processes the public site
   key. Run node server/scripts/auth-widget.cjs piped directly to
   node server/scripts/auth-canary.cjs without shell tracing, logging or tee.
   Keep helper stderr visible for operator instructions, but never log the pipe.
   Open a fresh normal-browser tab on the canonical login page. Review and run
   the generated private operator snippet in DevTools on that exact origin.
   Complete each genuine widget manually; responses go only to the temporary
   nonce-bound loopback listener and the unchanged private verifier pipe.
   If the browser refuses local-network access or CSP prevents the widget from
   loading, hold the rollout; never disable browser security or substitute test
   keys. The browser submission is not itself a Siteverify pass. The verifier
   calls the candidate middleware without exposing any production HTTP test endpoint.
   Wait over five minutes for the expiry control. Close the operator tab when
   finished; the helper removes its temporary snippet on normal exit.
5. Copy the signed output fields into Actions secrets and Render securely. Add the
   three AUTH_TEST values as short-lived Actions secrets. Never put the private
   signing key or Turnstile secret in Actions. Dispatch production on main with
   activation enforce. Verify the actual active Worker version and fresh login
   before deploying the same SHA on Render with AUTH_ACTIVATION=enforce. Render
   must use npm install and npm start, with lifecycle scripts enabled. Keep
   the signed evidence for identical instance restarts. A fresh build needs
   evidence less than one hour old. Check the Render deployment ID and run
   verify-recovery from main after backend deployment and after any rollback.
   The smoke check reads the same session twice, checks entitlement and protected
   metadata. Verify fresh login and actual document preview separately. Revoke
   the test session and remove test secrets after the window.
6. Any failure freezes the rollout. Use Render specific commit first, retain
   current OAuth and session settings, confirm active SHA, then restore the
   recorded Worker UUID if required. Verify live traffic and run verify-recovery,
   followed by a fresh test login. The workflow never switches infrastructure
   automatically on ambiguous failures. Manual dashboard changes and older
   unguarded commits are outside workflow concurrency and must be frozen.
