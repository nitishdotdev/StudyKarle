# StudyKarle discovery API • December 27

Base eaf4f98 already includes the search ranking fix. Local branch `perf/study-journey` uses the existing Express application, PostgreSQL and Knex. No migrations, dependency changes, browser changes, provider calls or production writes. Application code adds 75 lines and removes 93.

## Why Saved still scaled with file count

The previous optimization (af6fd73) batched a list of nested files. A root-level file, however, often has an empty ancestor array because the configured external Drive root has no mirror row. The generic material gate intentionally refreshes empty arrays from callers. With 60 such files it repeated a file read and a missing parent lookup 60 times. In addition the saved list loaded file metadata twice. A mixed list resolved the same student's access twice.

Commit 6a11b57 keeps the general material gate unchanged. Saved uses its own database-derived ancestry map and the same policy as Search. Missing map entries raise an error. A known empty chain is distinct from a missing entry. The joined file query supplies only the extra fields needed for classification and thumbnail eligibility. The API still serializes through the existing allowlist. One entitlement decision covers both collections for the duration of a single response. No authorization decision crosses a request boundary.

The model replaces depth-dependent round trips with one recursive query returning only IDs, parents and names. UNION removes shared parents and makes cycles terminate under a single statement snapshot. A per-node visited set orders breadcrumbs and prevents repeated nodes. Single-file requests preserve the prior review exclusion and reuse the already-loaded file and parent from #78. Batch requests still include all ancestry needed for year classification. No global cache or assumed maximum depth. A separate 20,000-row synthetic PostgreSQL 16 plan with two seeds and eight levels used unique index scans for both seed and recursive joins. Planner behavior for a large set of unrelated parent folders may differ. The full Saved list remains unpaged, so transfer and memory still grow with list size.

## Verification method

From server, use Node 22.24.0 and a new disposable PostgreSQL 16.16 instance, no DATABASE_URL, DB_HOST=127.0.0.1, DB_PORT=55439, DB_NAME=studykarle_course_test_journey and local test DB credentials. Run npm run migrate once on the empty database. Run `node scripts/benchmark-discovery.cjs` on each revision with the same script copied to the baseline. The script seeds and removes its own synthetic records. It creates a test token and exercises authenticated GET requests through the actual middleware, controllers, SQL and JSON serialization. It excludes login, browser rendering and external PDF bytes. There are five warmups followed by 100 sequential requests for each URL. Timing uses fetch through response body consumption, including loopback transfer. Each request must succeed with 200 and deny preview and download of the protected file. No Drive identifier may appear in JSON.

The fixture contains 60 files at the external root and four under eight folders beginning with Year 3. Search requests one of the deep files. Its stored path omits the year to require classification by ancestry. The root-heavy sample exposes worst-case behavior and does not represent a production distribution. Query counts include authentication, entitlements and resource ID translation. Responses were 17,376, 1,122 and 1,323 uncompressed bytes respectively. SQL response sizes count incoming socket bytes on warmed pg connections, including protocol overhead and excluding network headers. They are local observations, not Neon billing measurements.

## Measurements

| Local student API | SQL count | Median pg bytes | Before ms p50 / p95 / p99 | After ms p50 / p95 / p99 |
|---|---|---|---|---|
| GET /api/saved | 135 → 7 | 107,601 → 22,168 | 1049.34 / 1810.11 / 2071.06 | 131.21 / 268.27 / 379.17 |
| GET /api/search?q=Discovery%2063 | 15 → 7 | 5,579 → 4,611 | 31.23 / 104.39 / 417.42 | 48.53 / 100.78 / 253.26 |
| GET /api/drive/files/{id} | 16 → 8 | 10,665 → 5,130 | 57.30 / 187.66 / 435.22 | 51.39 / 115.01 / 313.96 |

The host shared two CPUs with other projects. On Saved the median improved 8.00× and incoming PostgreSQL bytes fell 79.4%. An initial pass before the legacy note adjustment recorded 572.42 → 63.12 ms. The improvement depends on list composition. Saved ended at 173,207,552 → 200,036,352 bytes of process RSS, with no claim about peak memory. The response still contains all rows.

Search and metadata were rerun separately with `node scripts/benchmark-discovery.cjs search metadata` because overlapping fixtures initially doubled the search results. The harness now checks the single expected result. An earlier isolated-fixture run measured p50 Search 53.17 → 36.04 ms and metadata 71.49 → 74.56 ms. Neither was consistently faster during these tests. Do not project these timings or traffic totals onto Neon or browser journeys.

Reversing the order yielded Search 76.26 → 74.96 ms median and metadata 80.54 → 77.46 ms, with identical wire sizes and query counts to the table. Depend on the query reduction, not on consistent latency gains for these two requests.

## Regression evidence and rollout

The first PostgreSQL test reproduced 33 Drive statements instead of two on 11 root files and one nested file. The candidate passed with two, including moving a parent out of and back into an academic year, granting synthetic semester access and revoking it. A second test enumerates all 64 three-node graphs with an absent root choice and checks 192 breadcrumb lists against independent walks. These bounded checks do not prove arbitrary graph correctness. The existing search test initially detected one parent lookup instead of two. It now requires exactly one and explicitly checks for the recursive query.

A mixed list exposed inconsistent academic flags. The HTTP mock already supplied the year label but the saved-note query omitted it. The PostgreSQL test failed on 6a11b57. Commit 3019c16 joins the same semester and year as note details and removes the internal label after classification. The test now passes and checks one access lookup and one latest-payment lookup for both collections together. This changes the Saved presentation, with no payment, entitlement or download-policy mutation.

With the disposable database, run `node --test test/protected-resource-postgres.test.js` (20 checks), then the resource-seo (12), search (1) and search-candidate-order (2) PostgreSQL files separately. The latter three ran on the ancestry change before the isolated legacy-note fix. All 35 passed. Separately, `node --test test/payment-http.test.js test/search-http.test.js test/material-access.test.js test/year-scope-property.test.js test/application-resource-view.test.js` passed 99 checks. No live credentials or accounts were used.

Review the two commits separately. No deployment performed. Before deploying, verify the backend and schema release alignment, run CI with PostgreSQL 17 and compare query plans for production-like folder breadth. Either code commit can be reverted without schema changes. If reverting both, revert the note adjustment first. A rollback of that fix restores the inconsistent Saved flag.
