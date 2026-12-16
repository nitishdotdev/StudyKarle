# Verified public study guides

## Editorial contract

Keep each subject on its existing URL. A subject guide explains how to choose a resource; a file summary describes that specific edition. Do not infer authorship, permission, solved status, dates or coverage from a filename. File inspection is not a redistribution licence. Keep source files, excerpts, private analytics and access links out of the repository. Do not offer a direct download, or change student access to make a guide useful.

## Reviewed scope · 16 December 2026

- [A · computer-organization-and-architecture-quantum-pdf](https://www.studykarle.me/resource/1-UhI7-SMfUlSLBy3XZYSOg01HUlhqHgh/computer-organization-and-architecture-quantum-pdf): Quantum Series: older KCS302 edition; not the BCS302 syllabus. No reproduction or licensing claim.
- [B · quesn](https://www.studykarle.me/explore/f/11nTiupTAjO10IvyO4oJL039VWDjGzK2h/quesn): Data Structures: two session/code pairs; keep practice sets and bank separate.
- [C · coa](https://www.studykarle.me/explore/f/1Kc5mrfKnJMuySP2pLy86taQ2DOv5YdGi/coa): COA: one BCS302 syllabus and practice hub. No dated 2025 paper verified in the subject collection.
- [D · dstl](https://www.studykarle.me/explore/f/1KzXvmycAnyiAC-Nh25pHwATiubpRErZ9/dstl): DSTL: distinguish BCS303 theory papers from revision sets. Use the corrected BCS303 Unit IV in the university’s v3 PDF.
- [E · unit-1-introduction-bitwise-learning-pdf](https://www.studykarle.me/resource/1estzQUfJYkz0I4HCxUfDFk3ZmzfKZmAh/unit-1-introduction-bitwise-learning-pdf): Bitwise Learning: Unit I summary, retain existing URL and title.
- [F · unit-2-notes-pdf](https://www.studykarle.me/resource/1dBjTxpPqdgLf6mYrdvKkBEgYo-55UQ1a/unit-2-notes-pdf): COA arithmetic: distinguish the lecture deck from the combined notes.
- [G · m4](https://www.studykarle.me/explore/f/13wdKBRXiQQdzI3KcxXY_38zPyGcHl_eX/m4): Mathematics IV: qualify BAS303/BAS403 by semester; no solved-paper claim. Update the Semester 3 link label.
- [H · tc](https://www.studykarle.me/explore/f/17sI9GHU7Jqm17T2JRdxVdwLwcxNhoATL/tc): Technical Communication: BAS401 revision only. Do not label two practice sheets as papers.
- [I · coa-all-units-multiatoms-pdf](https://www.studykarle.me/resource/16zS1luPKZpkBu9VbXq-I9vX4T-lf3dGV/coa-all-units-multiatoms-pdf): MultiAtoms: sampled topics across five units, no promise of completeness.

The old Bitwise path ending in `coa-unit-01-pdf` and the old Unit 2 path ending in `coa-unit-2-notes-pdf` already redirect to the current destinations. Keep both histories in measurement; do not create new slugs. Do not retarget the Sensors and Instrumentation page to a mathematics code. Leave the existing COA question-bank pilot intact.

## Sources and limits

- AKTU-issued [CSE and allied B.Tech second-year scheme, effective 2023–24](https://fms.aktu.ac.in/Resources/aktu/pdf/syllabus/Syllabus2324/B.Tech_2nd_Yr_CSE_v3.pdf#page=2), pp. 2–7: semester alternatives, BCS301, BCS302 and BCS303. The university’s v3, p. 7, puts algebraic structures in Unit IV. Do not use earlier copies that repeat Unit III logic. Check the applicable branch and year.
- AKTU [older second-year scheme](https://aktu.ac.in/pdf/syllabus/syllabus1920/B.Tech%202nd%20Year%20CSE%20&%20CSIT%20AICTE%20Model%20Curriculum%202019-20.pdf#page=3) for KCS301. The older and newer codes are not a guarantee that papers are interchangeable.
- AKTU [Mathematics IV course outline](https://fms.aktu.ac.in/Resources/aktu/pdf/syllabus/Syllabus2324/Mathematics-III_Mathematics_IV_Mathematics_V.pdf#page=3). Exam headers establish the sessions and codes actually available in this collection, not the student’s branch.
- Topic lists are original summaries from the reviewed resources, not transcriptions. Review the rights register separately before expanding distribution.

## Updating safely

1. Check the current public node, its entire parent chain, MIME, name/slug and modified time against the source. Inspect the pages, identify the title or exam header and record the edition privately. Resolve discrepancies before adding text.
2. Update `server/src/services/verifiedStudyGuides.js`. Use stable node IDs; omit unverified data. Include dependencies for every claim about linked files in its own section. The server rechecks paths, types and file versions. It omits a stale section or falls back to plain catalog metadata if the optional batch read fails. No new database schema or per-request document reads.
3. Review the public HTML and React render together. Match the visible intro to LearningResource data. Keep the guest action and approved file access unchanged, and use only current catalog URLs.
4. Against an isolated, migrated `studykarle_course_test_*` database with no DATABASE_URL, run `node --test test/verified-study-guides-postgres.test.js` and the existing resource SEO and protected-resource suites in the server directory. Build the client and run its discovery browser checks. Confirm a changed file or parent hides stale guidance, including in preview.
5. Before release, check the exact candidate on both services. After release verify HTTP, heading, robots, canonical, sitemap, links, access and small-screen rendering. Submit only materially changed, eligible URLs for recrawl. A sitemap entry is not proof of indexing; evaluate URL/query pairs over comparable complete windows.

## Offline academic provenance

Run `node server/scripts/review-academic-inventory.js < "$PRIVATE_CATALOG" > "$PRIVATE_RESULT"` outside source control. It uses only local JSON and core Node modules. It cannot read files from Drive, change a catalog, certify permissions or publish a page. Test with `cd server && node --test test/academic-provenance.test.js`.

1. Build a private input object with `snapshots`, an array of existing Year 1 and Year 2 public folder response data objects (`node`, ordered `ancestors`, `folders`, `files`). Supply an optional `sitemap` array of absolute canonical URLs. Do not include visitor records, payment data, document contents or signed download URLs. The first run yields a version per resource, bound to the exact ID, slug, parent chain, MIME and modified time. It is a metadata fingerprint, not a file checksum.
2. Inspect the authorized source, not just the slug. Keep a separate private `reviews` array. For each reviewed PDF supply `nodeId`, the previous run’s `version`, `checked` (YYYY-MM-DD), `kind`, `pages`, `source` (safe attribution), `inspection` (page references and short factual findings), and `rights` (`unverified`, `restricted` or `permission-recorded` with a separate `licenseRef`). Use the kinds in the script. Never automatically update a saved review’s version after the source changes.
3. Only inspected university theory papers can have `examHeaders` entries: each needs `header: "university-theory"`, a printed `code`, consecutive `session` such as `2023–24`, numeric `semester` and 1-based `page`. A paper bundle needs distinct headers. Use `mixed` or `unreadable` for ambiguous scans. Practice sets, internal tests, revision guides and banks cannot acquire exam headers. Do not record candidate identifiers. This validates evidence structure, not its truth.
4. Re-run against fresh public metadata. Exit 2 means gaps in the folder tree, unmatched records, stale evidence or invalid reviews. A file without evidence remains unreviewed even when listed in a sitemap. A missing sitemap entry is not proof that a page should be indexed. Review consent, licence scope and paid access independently. Never treat a source check as clearance to distribute, promote or monetize a file.
5. Only after human editorial and rights review, update the controlled references in the public guide registry. No private review record is imported into the runtime. Keep the restricted evidence ledger in the existing workspace.

### Offline triage for the remaining catalog

Use `server/scripts/triage-academic-inventory.py` **only** in a private staging directory (mode 0700), outside any tracked folder. It reads files already copied with authorized Drive access, never calls a service, never changes production, and does not ingest stored payments, user accounts or activity logs. Expected manifest JSON is an array of objects with `nodeId`, the 64-hex inventory `version`, the trusted source `md5`, and a relative local `path`. Use a fresh snapshot and checksum from the trusted source for each changed file; never infer either from a filename. Pass an empty array to populate the queue before obtaining any bytes.

```bash
umask 077
python3 server/scripts/triage-academic-inventory.py \
  --inventory "$PRIVATE/inventory.json" --manifest "$PRIVATE/batch.json" \
  --root "$PRIVATE" --output "$PRIVATE/queue-new.json"
```

Use `--prior "$PRIVATE/queue-old.json"` for incremental batches. An exact-version unseen record can be carried forward from a previous private run; a present file must match the new source checksum. Source mismatch, new revision, or missing content remains in the queue. SHA-256 groups identical file bytes, not lookalike documents. A hold signal propagates to exact-byte matches seen in the same durable queue.

- Optional `--ocr` uses local English Tesseract and Poppler; it samples at most four image/low-text pages per PDF. Text analysis is bounded to the first 36 PDF pages/slides and 64 MiB per source. DOCX and PPTX extraction reads primary body/slide text only. Any uninspected package part (including headers, notes, document properties, relationships or media) requires manual privacy review. Old classifier outputs must be rerun after an engine change; this does not release existing holds. Unreadable, partial, scanned, embedded-media or form documents require privacy review even when no readable field is flagged. Never infer absence of identity data from an automated result.
- JPEG (.jpeg/.jpg) has a 16 MiB byte limit, a bounded 2 MiB header scan and a first-frame limit of 6,000 pixels per dimension and 16 megapixels total. Optional offline OCR can raise a filled-field signal; clean OCR, skipped OCR and unreadable bytes all require manual review. A retry of identical bytes cannot downgrade an earlier positive JPEG hold. Existing PDF/Office engine-2 records still resume normally. Legacy DOC and PPT stay unsupported.
- Examine the hold queue first using the signed-in private review process. Keep the app hold in place until a human has verified a clean version and the owner approves its release. Do not paste identity values, rendered scans or source links into public issues, SEO tools or analytics.
- `confidence` is for the proposed document category only. A printed exam header and contiguous academic session are hints, not original authenticated records. Every result has `authenticity: unverified` and `rights: unverified`. Only the separate manual inventory workflow can record reviewed evidence. No automated registration, links, indexing, permissions, or releases.
- Store the queue privately in the existing workspace. Do not upload source copies, local manifests or extracted text to public repositories. Exact IDs, file hashes and extracted hints remain in the owner-only queue. Delete temporary source copies after the private checkpoint has been verified.

Run the synthetic tests with `PYTHONDONTWRITEBYTECODE=1 python3 server/test/academic-triage-test.py -v`.

## AKTU subject code finder

The static finder covers 74 verified codes across 47 Year 1 and Year 2 subject titles. It distinguishes the 2022–23 Year 1 common scheme, selected 2026–27 CSE-stream courses and two Year 2 CSE schemes. Each row records the effective scheme and semester independently of the StudyKarle folder layout, and links to the AKTU scheme page. It does not select a scheme for a student, label papers, or change resource access. Do not combine newer and older codes into a single syllabus.

The practical expansion uses the Semester 1–2 laboratory rows in the common 2022–23 scheme, and the Semester 3–4 tables in both the 2023–24 and [2019–20 Year 2 CSE schemes, pp. 2–3](https://aktu.ac.in/pdf/syllabus/syllabus1920/B.Tech%202nd%20Year%20CSE%20&%20CSIT%20AICTE%20Model%20Curriculum%202019-20.pdf#page=2). Do not point practical records to theory notes, or infer a course from its numeric suffix: BCS403 and KCS403 are unrelated subjects. These rows document courses, not the availability of lab manuals.

The new slot evidence comes from AKTU’s [2022–23 Year 1 common scheme, pp. 2–3](https://aktu.ac.in/pdf/syllabus/syllabus2223/Syllabus_BTech_First_Yr_Common_other_than_AG_%26_BT_effective_from_2022_23_R.pdf#page=2), [2023–24 Year 2 CSE and allied scheme, pp. 2–3](https://fms.aktu.ac.in/Resources/aktu/pdf/syllabus/Syllabus2324/B.Tech_2nd_Yr_CSE_v3.pdf#page=2) and [2026–27 AKTU first-year scheme, pp. 2–4, 7 and 9](https://gnindia.dronacharya.info/APS/Downloads/Syllabus/1st-Year-Syllabus-Scheme-31072026.pdf#page=2) hosted by Dronacharya. The 2026–27 CSE labels remain separate instead of assuming equivalence to B-series resources. Scheme labels identify effective sessions; paired course slots depend on college allocation.

Extend `client/src/content/aktu-subject-codes.mjs` only after checking the official scheme and matching the catalog URL. Check that the unfiltered indexable page, local filter and lesson links agree. The page does not boot the application, request student information, or collect analytics.
