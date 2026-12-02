# Server query and Drive-call audit

## Method

`server/scripts/perf/query-audit.js` boots the real Express app against a local
throwaway PostgreSQL 16 cluster (127.0.0.1:55432). It counts every knex query
per HTTP request through a knex `query` listener. The googleapis Drive client is
replaced with a call-counting stub, so no request can reach Google.

Three principals (unpaid student, paid student, admin) run nine workflows each.
The script also records a SHA-256 prefix of each response body, which lets the
before and after runs be compared for identical output.

- Before: `origin/main` (67c2e43), copied into /tmp with `git archive`.
- After: this branch, `perf/server-startup-and-queries`.

## Result: database queries per request

| Workflow | Unpaid before → after | Paid before → after | Admin before → after |
|---|---|---|---|
| listRoot `/api/drive` | 9 → 6 | 9 → 6 | 5 → 4 |
| listFolder Year 1 (1 folder, 3 files) | 18 → 9 | 18 → 9 | 10 → 7 |
| listFolder Physics (2 folders, 6 files) | 31 → 10 | 31 → 10 | 15 → 8 |
| listFolder Unit 1 (12 files, depth 3) | 44 → 11 | 44 → 11 | 20 → 9 |
| getFile Unit 1 p1 (depth 3) | 16 → 11 | 16 → 11 | 14 → 9 |
| getFile Year 3 note 1 (unprotected) | 14 → 10 | 14 → 10 | 12 → 8 |
| thumbnail Unit 1 p1 (cache miss) | 9 → 9 | 10 → 10 | 8 → 8 |
| saved list (12 files depth 3 + 3 files) | 120 → 9 | 120 → 9 | 90 → 7 |
| continue-studying (2 opened) | 17 → 15 | 17 → 15 | 1 → 1 (403 in both runs) |

The saved list drops from 120 queries to 9 because each row used to walk its own
ancestor chain and resolve entitlement separately. The admin continue-studying
workflow returns 403 in both runs, so the fixture does not exercise that path for admin.

## Result: Drive client calls per request

| Workflow | Before | After |
|---|---|---|
| thumbnail, paid student (cache miss) | 2 `files.get` calls | 1 |
| thumbnail, admin (cache miss) | 2 | 1 |
| thumbnail, unpaid student | 0 (placeholder, no Drive call) | 0 |
| All listing, file, and saved workflows | 0 | 0 |

The removed call was a one-byte media "range probe" in
`server/src/services/driveService.js` `getThumbnail`. Its response was discarded and
its error was only logged, so the thumbnail output does not change.

## Equivalence check

For all 27 principal and workflow pairs, the HTTP status, response body hash, and
body length are identical before and after. Access flags (`protected`, `canPreview`,
`canDownload`, `accessCode`) are part of those bodies, so who can see what is unchanged
for the covered workflows.

Full test suite on the branch (`cd server && npm ci && npm test`): 429 pass, 0 fail.

## Changes kept

- `driveController.js`: `getFile` reuses the ancestor chain the service already loaded.
  `decorateListing` batch-loads nodes with `findByIds` and resolves entitlement once per listing.
- `savedController.js`: resolves entitlement once per list. Batch-loads files and ancestors
  with `findFilesByIds` and `findAncestorsForNodes`.
- `continueStudyingService.js`: loads entitlement once per request and passes it to each row. (Historical; feature subsequently removed.)
- `materialGateService.js`: `authorizeDriveNode` and `authorizeNote` accept an optional
  pre-resolved entitlement. When it is omitted, behaviour is unchanged.
- `driveNodeModel.js`: adds `findByIds`.
- `driveService.js`: removes the thumbnail range probe.
- `server/test/payment-http.test.js`: adds mock versions of `findByIds` and `findFilesByIds`
  for the new model calls. Test mock only, no payment logic changed.

## Change reverted

`materialGateService.withAncestors` previously trusted only a non-empty `ancestors` array.
The branch had changed this to trust an empty array as well. That would skip the
ancestor walk for any caller passing `[]`, so it was reverted. Every current caller already
passes the true chain, so the change saved no queries in practice and added risk for future callers.

## Limitations

- Only the workflows in the script are measured. Notes in the saved list (`saved_notes`
  rows) are not seeded, so `decorateNotes` is covered by code review and the test suite only.
- Drive preview and download streams are not counted. The stub covers only `files.get`.
- Counts come from a fixture of 27 Drive nodes and 3 users. Real folders are deeper
  and larger, so absolute numbers in production will differ. The per-row reduction is what matters.
- Timings were not reported. The runs were on a shared local machine and are not comparable to Render.
