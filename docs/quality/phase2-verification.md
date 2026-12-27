# StudyKarle • candidate verification

## End-to-end Saved measurement

This measures a browser opening /saved with a synthetic student session. It includes startup of the page, /api/auth/me, /api/saved, SQL, response decoding, React routing and the point where all 64 file headings have nonzero layout height. It excludes credential entry, payment, downloading documents, the time to launch Chromium and any internet requests. The harness denies off-origin requests. Each new 375 × 812 browser context receives a fresh cookie for the same seeded account. All 64 files have to render, the Saved API must succeed exactly once, and horizontal overflow must be absent. The synthetic list contains 60 root files and four nested files under eight levels. This favors the root-file optimization. No claim about field performance.

Node 22.24.0, local PostgreSQL 18 and system Chromium. Each block has two warmups and 20 measured samples. Both backends use the same built client assets. A test driver change at 5160f90 adds browser mode to the API fixture. Keep the database exclusive during runs. Results are nearest-rank milliseconds.

| Run order | p50 | p95 | Maximum |
|---|---:|---:|---:|
| Prior eaf4f98 | 1398.10 | 1511.28 | 1599.76 |
| Combined | 1141.81 | 1301.21 | 1322.15 |
| Combined | 1098.22 | 1412.91 | 2587.37 |
| Prior eaf4f98 | 1304.48 | 1483.09 | 1483.19 |

The median fell 18.3% and 15.8% respectively. The worst candidate outlier exceeded both baseline maxima. The separate API-only measurement used PostgreSQL 16.16 and a different workload on the same shared machine. Never divide the API and browser timings to estimate browser cost.

Reproduce with npm run build from client. Follow the isolated setup in [discovery measurements](../performance/saved-discovery.md) on PostgreSQL 18. Set BENCH_CLIENT_DIST to the absolute built client dist directory, STUDYKARLE_CHROMIUM_PATH to the installed binary and NODE_PATH to a test installation of Playwright 1.64.1. Run node scripts/benchmark-discovery.cjs from server. Use both benchmark scripts on the previous checkout, keep the same dist and alternate run order. No product dependency is required.

## Release and recovery

See [server startup](../performance/server-startup.md). Three contract checks and a PostgreSQL test passed. Exhaustive enumeration of 81 possible 0/1/2-copy suffixes accepts only one copy of each migration. Synthetic transaction rollback restored the original schema after testing a missing unique key, an invalid nullable column and a held lock. A test exposed that the installed PostgreSQL Knex dialect ignored its readOnly option. The gate now explicitly sets transaction isolation and read-only mode before any inspection. A production-mode local process rejected the previous 32-file ledger, left it unchanged and started on the current 36-file ledger. The new browser build guard failed against the actual legacy health payload as intended.

The combined PostgreSQL 18 run passed 91 tests in 16 files, including two original release checks. The additional alias regression then passed with the other three release checks. This gives 92 distinct tests. The historical fixture ran from seed, then again on a pg_dump restored into a separate database. Both passed legacy-before-upgrade, uuid-after-upgrade, legacy-application-rollback and uuid-reapplied. The release checker passed on the recovered database. No customer backup was used. The previous app's npm prestart is a separate failure mode described in the runbook.

## Browser coverage

Against the prior built UI, unchanged by the backend and build checks, the 67 synthetic discovery cases passed on system Chromium and Firefox 157. Firefox initially crashed inside the sandbox before page creation and completed outside it. WebKit 27.2 passed 65 tests in the full run. Menu interaction and offline notice visibility timed out. Both passed on an unchanged focused rerun. Treat these as timing-sensitive until repeated in CI. The WebKit libraries were supplied locally. No test timeouts or assertions were changed. These fixtures exercise mocked API responses, separate from the real local Saved benchmark. The combined client build passed its 12 script and 8 additional cache tests.

A fresh complete WebKit run passed all 67 cases. The previous preview fixture could create a blank canvas. A new pixel assertion failed on that fixture. The replacement paints a blue interior with a white margin. The three affected scenarios passed on each engine, including mobile and desktop. These reruns overlap the suites above. They exercise synthetic documents only.

## Final server checks

Two existing checks rejected extra JSON fields on the health endpoint. Keeping the exact status-only body and moving compatibility information to the X-StudyKarle-Contract header fixed both. All 18 focused checks and all 531 server tests passed. A local production-mode build check accepted the matching header and rejected the legacy response. The header value is `uuid-v4;checkout=3;uploads=1`.
