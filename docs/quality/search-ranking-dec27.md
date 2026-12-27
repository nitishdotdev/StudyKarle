# StudyKarle search ranking • 27 December 2026

Local branch `perf/study-dec27` starts at [c76a674](https://github.com/nitishdotdev/StudyKarle/commit/c76a674). Commit `0db523b` changes the authenticated search ranker and adds tests and a benchmark. No push, deployment, live data mutation, dependency change or additional spend.

## Offline before and after

Node 22.24.0 on a shared Cloud machine, 10 warmups then 100 timed runs per size, synthetic titles, query “binary tree”. Timing covers ranking and correction only. Each search can admit up to 200 candidates from each of two sources. Both versions returned 31 and 301 hits respectively with the same suggestion “Binary Tree 0”.

| Candidates | Median CPU ms before → after | CPU speedup | Wall p50 / p95 / p99 ms before | Wall p50 / p95 / p99 ms after |
|---|---|---|---|---|
| 40 | 7.410 → 0.469 | 15.8× | 17.998 / 58.433 / 75.570 | 0.456 / 2.449 / 5.274 |
| 400 | 131.685 → 4.457 | 29.5× | 385.314 / 944.466 / 1138.040 | 4.810 / 13.506 / 38.047 |

Other test processes ran concurrently. Wall times are sensitive to scheduling. CPU uses Node process user plus system time, including GC. No API timings, production savings or UX improvements can be inferred. Database calls eliminated by this change equal zero. The client is unchanged. Its build emitted 2,386,300 bytes of .js and .mjs under dist/assets, including the 1,292,870-byte PDF worker. No bundle reduction claimed. Production code changed by +37/−48 lines, tests +33/−8 and benchmark +32.

Reproduce from the repository root with Node 22.24.0 and dependencies installed via npm ci in both packages. Copy the identical benchmark into a clean baseline worktree. Retain the two outputs separately.

```sh
git worktree add --detach ../study-ranking-base c76a674
cp server/scripts/benchmark-ranking.js ../study-ranking-base/server/scripts/
node ../study-ranking-base/server/scripts/benchmark-ranking.js
node server/scripts/benchmark-ranking.js
node --test server/test/search-{ranking,ranking-property,suggest,http}.test.*
(cd client && npm run build)
```

## Regression and invariants

- **P1 • BR-06 / I-017 fixed locally.** The previous 48-character comparison admitted a four-edit title at budget three. For normalized queries up to the validator limit of 100 characters, an edit path costing at most three cannot leave the three-cell band around the diagonal. Each accepted edit path therefore includes the suffix. Rejecting length gaps greater than three and stopping when an entire row exceeds budget preserve all eligible paths. The ranker retains a one-edit typo at character 100. Keep the validator and bound aligned.
- **P1 • Repeated scoring fixed locally.** Each candidate is scored once, prior to filtering and sorting. Rank, title length, locale ordering and stable ties govern pagination. A getter counts score inputs and identity assertions check stable ties. No permission decisions are cached. Authorization, query selection and payment code are unchanged.
- Four of five checks in the revised property file failed when run against the baseline ranker. All five passed after the change, including the two previously deferred regressions. Three fixed-seed properties run 2,000 cases each against reference edit distance or expected ranking. This is empirical testing. All 48 focused search checks passed, including HTTP and client suggestions. Client build passed with 12 script tests. The server npm test process began before edits and ran all revised ranking tests after the changes landed. It passed 531 of 531 with no skips or TODOs. The 48 focused checks ran separately on the final code. Local PostgreSQL connection warnings mean this does not establish database readiness.

## Release ledger

- **P0 • Check release alignment before promotion.** Both public domains and Render served 838d45cd5. The newer Vercel build c76a674 had no public domain assigned. The difference includes the four 20261226 migrations. Verify the applied migration ledger, backup and isolated restore before any release. This patch needs no schema work. [Open PR #123](https://github.com/nitishdotdev/StudyKarle/pull/123) touches Office authorization, with no overlap in changed files. Leave that review separate. Revert 0db523b to restore the prior ranker if needed.
- **P1 • Still unverified.** Production paid-user workflows, API percentiles, field Web Vitals, memory, provider backup recovery and browser/device checks need separate qualification. Do not attribute Neon egress changes to this CPU patch. No security remediation or full history coverage claimed. The 315-commit history was sampled around the ranking fixes and the existing bug registry.
- **P2 • Follow-up.** Capture representative sanitized candidate distributions and end-to-end timing before further tuning. Preserve stable sorting and keep the fixed-seed suite in the existing server CI matrix.


## Disposable PostgreSQL verification

On a separate local PostgreSQL 16.16 instance, Node 22.24.0 applied 36 migrations to a blank test database. All 85 tests across the 14 PostgreSQL files listed in the [CI workflow](../../.github/workflows/ci.yml) passed in workflow order. These include search ordering and visibility, checkout refresh, payment provisioning, password reset concurrency, protected resources and semester access. Email delivery was disabled. CI specifies PostgreSQL 17, so rerun there before release.

The same workflow's upgrade rehearsal passed twice, first on synthetic historical data and then on its independent custom-format pg_dump restored with pg_restore --exit-on-error. Both runs passed legacy-before-upgrade, uuid-after-upgrade, legacy-application-rollback and uuid-reapplied using 838d45cd5 on Node 20.20.2 with its own dependency lock and the local candidate on Node 22.24.0. This verifies the fixture's historical account assertions through application rollback and forward migration. No production database, customer records or Neon backups were accessed. The actual migration ledger remains unknown.
