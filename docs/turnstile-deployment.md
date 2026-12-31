# StudyKarle release and recovery

## Establish the current baseline

Freeze competing releases, including dashboard operations. Record the UTC time, reviewed main SHA, CI run, Worker version and traffic split, Render deploy ID and live SHA, enforcement mode and non-secret configuration revision. Keep auto deploy off. Check that the version can still be retrieved, its assets are recoverable and the previous backend can still be built under its release gate. Review migrations, request contracts, permissions, rate limits, CSRF, password and session compatibility, Google callback and resource access. Confirm a database recovery point separately.

A Worker script ETag alone cannot identify its static assets. Match the deployment record and release message to a reviewed revision and verify the served assets. If the live version differs from the expected rollback version, stop. Resolve provenance and rollback compatibility through owner review before any authorized change to a release guard. Never use an old version from this document as a deployment target.

## Recovery evidence for PR #163 (2026-12-31 UTC)

The Cloudflare build 7caddf38-af96-457c-b206-bfb6444e5ae7 and Render
dep-dcqas60473hc73afleog both came from c56386e852062145bba6b896d67a16604c5dd095.
Worker 14f75b32-6b78-41e1-8e0f-78ef183877c3 was retrievable and served 100%.
The independent main build trigger now validates only. Render auto-deploy is off.
The owner confirmed the matching application pin. No linked groups or activation
fields were observed. For recovery use the same full commit and matching pin
with unchanged OAuth and session settings, then follow the ordering below.

A clean Node 24.24.0 rebuild passed the build and restart gates with matching
fixture configuration. Worker dry run passed and the entry JS and finder CSS
matched served hashes. The isolated main → candidate → main PostgreSQL exercise
passed release, access and protected-resource tests at each step with no schema
delta. Live unpaid and paid sessions survived reload and showed the expected
different access to the same PDF. Admin overview, analytics and payment filters
loaded. Neon reported six hours of rolling history. Recheck retention and the
actual restore target before any database recovery. No production restore or
rollback was run. Recheck live state immediately before promotion.

## Application release before enforcement

Use this path only for a confirmed pre-enforcement service. Never use it to revert an activated service. In server/scripts/auth-release.cjs, applicationOnly requires the exact Render revision pin, service and Google redirect URI. The activation, evidence and signature fields must all be absent, including blank values. Never clear these fields to make the check pass.

1. Review the final diff and obtain release authorization. The application workflow requires a successful push CI run on current main with the literal marker `[application-release]` in the head commit message. Check the workflow's exact expected 100% Worker version before promotion.
2. Let the workflow build without a widget key, check the Worker and verify the public login shell and anonymous session response. Record the new Worker UUID and its application revision. Confirm actual sign-in and private response caching separately.
3. With explicit approval, pin AUTH_APPLICATION_REVISION to the same full main SHA on Render. Deploy that specific commit once with lifecycle checks enabled. Verify the live revision, database reads, session continuity, entitlements and protected content. Hold on any unexpected response.
4. If only the Worker changed, restore the verified previous Worker. If both changed, use the compatible previous Render revision and its matching application pin first, preserving OAuth and session settings. Confirm backend health and revision, then restore the recorded Worker if needed. Verify login, reload, payment state and protected access. Never automatically reverse a database migration.

## Mandatory production authorization

Activation is a separate decision requiring explicit approval. Use the signed workflow in .github/workflows/cloudflare-deploy.yml. Never treat an existing application pin, a successful build, synthetic tests or the presence of keys as signed evidence.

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

## Evidence and failure handling

The operator must verify the current fallback pair before signing and again immediately before promotion. Check the two canonical hostnames, callback, service, exact revision, widget, configuration and backend identity bindings in server/scripts/auth-release.cjs. Remove the application pin only as part of the authorized transition to enforcement. Keep all release guards intact.

Require genuine results for every action and control in the gate's checks array. Use isolated tests for provider outages. A failed, missing, stale or mismatched result blocks activation. Requalify after any relevant change. The signed record's one-hour build window does not renew on restart. A matching restart exception never authorizes a new build or rollback build.

For an enforced service, verify recovery eligibility through the signed path before rollout. If the previous build cannot be restored with valid evidence and preserved settings, hold and escalate. Never fall back to application-only mode. Keep sanitized outcomes and timestamps without identities, cookies, proofs, codes or secrets.
