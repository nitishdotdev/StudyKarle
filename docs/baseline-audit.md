# Phase 1 — Baseline measurements and audit

Status: read-only audit. No application behaviour, dependency, or schema was changed.

- Base commit: `67c2e4363c8f41717269eee71f65b78240b8d7c8` (`main`, after PR #49)
- Environment: Linux sandbox, Node 22.23.5, npm 10.9.9, clean `npm ci` in `client/` and `server/`
- PR #47 (draft, NO-GO) is not included. Its branch is out of scope for this baseline.

## 1. Measured

| Area | Result | Notes |
| --- | --- | --- |
| Client production build | Exit 0, about 5 s, 235 modules | `npm run build` includes prerender and `test:seo` |
| SEO validator | 8 public pages validated | `client/scripts/validate-seo.mjs` |
| Client JS (`dist/assets/*.js`) | 998,795 bytes raw total | Largest: `pdf.*.js` 444 KiB raw / 132 KiB gzip; `react-vendor` 162 KiB / 53 KiB gzip; `axios` 58 KiB / 22 KiB gzip |
| Client CSS | 50,102 bytes raw total | Largest: `index.*.css` 38.7 KiB / 7.6 KiB gzip |
| Server test suite (`npm test`) | 429 pass, 0 fail, 0 skipped, about 15.3 s | 51 entries in `server/test/` |
| Source LOC (JS/JSX/MJS/CSS, excl. tests and lockfiles) | 26,933 | `client/` and `server/` |
| Test LOC (`server/test/`) | 12,511 | |
| Production dependencies | client 8, server 19 | |
| Dev dependencies | client 5, server 1 | Client has no lint or test script |

Bundle sizes are build output, not user-facing load measurements. Initial page weight depends on which chunks are fetched on first paint, which this audit did not trace.

## 2. Not measured (needs a live or staging environment)

These baseline items from the brief were not measured in this session:

- Core Web Vitals (LCP, INP, CLS), TTFB, and initial page load in a real browser
- API latency at p50, p95, and p99; database query times and per-request query counts
- Google Drive API calls per workflow; Render cold-start and warm startup time
- Memory use, browser request counts per page, CI workflow duration

Production hosts were not contacted in this session. Earlier session notes record that production DNS was unresolvable from this runtime. Staging does not exist (KNOWN_ISSUES I-009), so these measurements need an owner-provisioned environment.

## 3. Findings

### 3.1 Unused dependency candidate
- `react-dropzone` (`^19.2.0`) is declared in `client/package.json` and has no import anywhere in the repo. Candidate for removal in Phase 5. Not removed here.

### 3.2 Advisories (`npm audit --omit=dev`)
- Server: 7 moderate, 0 high, 0 critical. Affected packages: `gaxios`, `gcp-metadata`, `glob`, `googleapis-common`, `minimatch`, `rimraf`, `uuid`.
- Client: 2 moderate, 0 high, 0 critical. Affected packages: `react-router`, `react-router-dom`.
- These are not reachability-tested and no fixes were applied. Breaking upgrades need separate review, as the brief requires.

### 3.3 Migration execution runs twice by design, and the Render command is outside the repo
- `server/package.json` has `prestart: node scripts/migrate-on-start.js`. `npm start` triggers it automatically.
- `npm run migrate` runs `baseline-existing-migrations.js` followed by `knex migrate:latest`.
- If the Render start command is `npm run migrate && npm start`, migrations run twice per start. The Render dashboard setting is not in this repository, so it was not verified.
- `docs/ai-memory/HANDOFF.md` states that production `npm start` runs migrations first. Removing one path is therefore an owner decision together with a dashboard change. Not changed here.

### 3.4 Dynaura (Phase 6 prerequisite)
- `dynaura` on npm: version 0.2.2, MIT licence, repository `ashutoshswamy/dynaura`.
- Peer dependencies include `react >=18` and `react-dom >=18`, which the client satisfies. Also lists Vue, Solid, and Angular peers.
- Version 0.2.2 is early. Accessibility behaviour, reduced-motion handling, and the installed dependency tree still need review before integration.
- Current toast system: `client/src/context/ToastContext` is used in login, signup, sharing, upload, and sidebar components.

### 3.5 Unverified references in the brief
- "Spoken Spider" was not resolved or installed. Per the brief, a verified substitute crawler must be recorded if it is used.

## 4. Proposed follow-up PRs (not started)

1. Phase 2: historical bug registry and regression tests (server-side tests only, no app changes).
2. Phase 5: remove verified-unused code and dependencies (starting with `react-dropzone`), with each removal checked against static, dynamic, and test references.
3. Phase 6: Dynaura review, then integration behind the existing `ToastContext` interface.
4. Phase 7: custom 404 page, empty states, and SEO fixes. Coordinate with PR #47 first, since it touches the same routing and SEO files.

Phases 3–4 (performance, security/auth/payments) and phase 8 (deployment) need owner decisions listed in `docs/ai-memory/KNOWN_ISSUES.md` (I-011, I-013) and in the repo's `CLAUDE.md` boundaries.
