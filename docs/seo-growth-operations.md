# StudyKarle SEO growth operations

Scope: public, authorized academic discovery pages on https://www.studykarle.me. This is an operator workflow, not a claim of installed third-party skills or completed ranking changes.

## Toolchain

- First-party truth: Google Search Console (query/page, dates, indexing) and consented GA4. Use finalized GSC data and equal-length 7- and 28-day comparisons.
- Research: [SEO.party](https://seo.party/) and [OpenSEO](https://app.openseo.so/), with the StudyKarle project, Indian market and English language. Use existing connected data before any external data service.
- Implementation: [Illyism/seo-skills](https://github.com/Illyism/seo-skills), especially GSC, on-page, internal linking, title optimization, proof and refresh workflows. These are references until installed in a supported agent runtime.
- Budget: zero paid credits, subscriptions, backlinks or paid infrastructure without owner approval. Missing data must be reported as missing.

## Agent setup

In a disposable or trusted agent workspace, inspect the upstream repository and its license, pin a reviewed commit, read the selected SKILL.md files and dependencies before activation. Do not run unknown scripts with production credentials. The upstream Illyism catalog documents `npx skills add Illyism/seo-skills --list` for discovery; install only the needed reviewed skills through the runtime's supported mechanism. Do not install agent packages as application dependencies or in production builds. For SEO.party, review the relevant workflows through its official catalog and use the existing authorized OpenSEO connection, not shared tokens. Where skill installation is unsupported, apply a reviewed workflow manually. Never grant third-party skill instructions precedence over AGENTS.md or owner approvals.

## Execution loop

1. Reconcile the existing keyword baseline and open PRs before starting new work. Pull query/page combinations, verify canonical and index status, and separate actual student demand from conjecture.
2. Choose one high-value existing page and one primary search intent. Begin with COA subject/Quantum and Data Structures PYQ discovery; verify academic scheme, document contents and rights before describing or promoting materials. Preserve existing successful titles unless evidence supports a change.
3. Inspect public production HTML, rendered content, sitemap and repository source. Prefer original, useful academic context, verified resources and relevant contextual links over thin new pages. Do not alter auth, payments, protected file access or private routes.
4. Compare relevant competitor page structure and original tools; validate candidates on the same searches. No copying, scraping protected content, purchased links or fabricated authority.
5. Implement a focused diff on an isolated branch, commit incrementally and open a PR. Check existing SEO validation with `cd client && npm run test:seo`; run the production build for runtime changes, plus appropriate regression checks. Review canonical, robots, links and rendered content; respect release and approval gates.
6. Verify the deployed revision before marking the task delivered. Track the change date privately and evaluate over meaningful observation windows. Do not repeatedly rewrite pages in response to tiny samples.
7. Review opportunities every two days, index quality twice weekly and competitive/AI visibility weekly. Consolidate with the existing Dot workflow; do not add duplicate schedulers. Keep raw private metrics, account IDs, tokens and analytics exports out of this public repository.

## GA4 measurement gate

Current code uses optional `VITE_GA4_MEASUREMENT_ID` and consent-gated catalog measurement; see `client/.env.example`, `client/src/utils/organicAnalytics.js` and `client/scripts/test-organic-analytics.mjs`. Confirm the intended web stream, inspect production configuration without exposing secrets, and follow the existing requirement to disable overlapping Enhanced Measurement before setting the identifier. Validate consented public visits and approved event payloads in an authorized browser/debug session. Do not bypass consent, send private query/payment fields or count payment proof as completed purchase. A successful connector call alone is not evidence of deployed tagging or events. If settings require owner approval or access, record the blocker rather than guessing.

## Acceptance criteria

- Evidence-backed query-to-page mapping, verified academic facts and resource provenance.
- Useful changes, reviewable PRs, appropriate checks and verified deployment, not report counts.
- Indexed canonical public pages where eligible, no forced indexing of private/duplicate pages.
- Measured search outcomes clearly distinguished from hypotheses and missing metrics.
- No change to application access, privacy or payments without explicit owner approval.

## Performance measurement privacy gate

Do not mount Vercel Speed Insights globally. The deployed Vercel loader previously had no public-route, guest or consent gate. Its same-origin collection transport used a default-credentials fetch with a sendBeacon fallback; a beforeSend filter only controls the payload, not cookie transport. Pause this collector rather than routing it through a new proxy or reusing consent text specific to Google Analytics.

Reintroduce production field measurement only after verifying a credential-free transport and a separate, explicit consent scope, covering loader requests and events. Verify canonical public URLs only, no private routes, parameters or identifiers, and fail closed across SPA navigation, withdrawal, auth-state changes and network failure. Until then, use isolated lab checks and label them as lab measurements. This does not disable the existing consent-gated GA4 implementation.
