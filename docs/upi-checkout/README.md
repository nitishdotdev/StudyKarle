# Semester checkout

The offer and payment stages share the semester overview. The offer still waits for Continue. The payment card reads the QR, payee, UPI ID, validity, amount and reference from the checkout response. If the QR is missing or fails to load, the existing UPI URI opens the app. Manual entry stays available. Copy failures leave selectable text and an announced instruction.

Viewing rights, educational use, third-party ownership and removal information expand before the payment controls on both screens. Administrator approval is required. Guest refresh, proof submission and entitlement decisions stay in the existing handlers. No new requests, dependencies, migrations or environment variables are needed.

## Local screenshots

Captured in Chromium with a synthetic student. The server preview function generated the same nonpayable test QR and reference for both builds. The semester date is test data. Never use these examples to transfer money.

| Screen | Main at cd4d12e | Updated |
| --- | --- | --- |
| Offer | [Before](before-offer.png) | [After](after-offer.png) |
| Payment at 1366 px | [Before](before-1366.png) | [After](after-1366.png) |
| Payment at 390 px | [Before](before-390.png) | [After](after-390.png) |

Mobile full-page captures include the fixed navigation in its initial viewport position. See the [first screen](mobile-top.png) and [scrolled controls](mobile-controls.png) for actual mobile views.

## Verification

Run `npm test` in server. In client run `npm run build`, then serve with `npm run preview -- --host 127.0.0.1 --port 4173`. With Playwright available as in CI, run `node --test scripts/test-discovery-browser.cjs` for each STUDYKARLE_BROWSER value (chromium, firefox, webkit). Fixtures intercept API traffic. Never submit real payment proof.

- At 1366 px the QR top moved from 773 to 268 CSS pixels. At 390 px it moved from 963 to 412. The QR decoded to the exact server-generated test URI, including INR 9.00 and the note. Chromium clipboard reads matched the fixture.
- Checked widths 320, 360, 390, 768, 1024, 1280, 1366 and 1920 in three engines. No horizontal overflow on the payment screen. Axe found no violations at 320 and 1366 on this step. Manually check screen-reader output and device scanning before production qualification.
- Gzipped AccessPage JavaScript changed from 6.59 to 7.45 kB. Shared CSS changed from 8.62 to 8.95 kB. These Vite build sizes do not measure field Core Web Vitals.

## Deployment and rollback

Require green checks, independent release qualification and explicit authorization. Record the current production Worker version and matching Git revision. Confirm the release workflow's rollback guard matches production. Stop on a mismatch. Use the existing [Cloudflare runbook](../cloudflare-frontend-migration.md) and approved release workflow. Verify the shell, offer, restricted viewer and read-only API preflight. Use synthetic checkout tests for proof submission.

If payment identity, QR rendering, entitlement or navigation regresses, halt promotion or restore the recorded Worker and assets through the approved rollback process. Verify the previous version and repeat read-only smoke checks. Leave Render, Neon, entitlements and payment history untouched.
