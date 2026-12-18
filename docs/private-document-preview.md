# Protected document previews

The signed-in viewer keeps existing library membership, entitlement, privacy hold and download rules. Native PDF uses the original range path. PNG, JPEG, GIF and WebP (up to 8 MiB) and UTF-8 TXT/CSV (up to 256 KiB) require supported MIME without a contradictory known extension; bytes are then checked and returned with private, no-store and nosniff headers. New buffered reads share two runtime slots and have a ten-second body deadline. There are no analytics, migrations or new network services.

The viewer never returns original DOC/DOCX/PPT/PPTX/XLS/XLSX bytes or Google Docs, Slides or Sheets source content. Those formats are unavailable by default. With an independently approved private Drive folder and a precomputed PDF derivative, the authenticated viewer resolves that derivative after authorizing the original. The resolver requires current Drive version, strict owner-only permissions, current source ancestry inside the configured library, isolated private folder ancestry, a unique version-bound filename, verified PDF MIME and size, then verifies the body before serving it without range or caching. No raw storage locator is sent to the client.

Do not configure `GOOGLE_DOCUMENT_PREVIEW_FOLDER_ID` until the approved operating procedure verifies a dedicated private My Drive folder outside library and review ancestry, minimal Drive access, an audited offline conversion toolchain and a verified artifact pipeline. The resolver does not create or convert files. Shared files, missing/outdated derivatives, unsupported formats, or failed checks remain unavailable. Real files and credentials must never be copied into this repository, logs or external tools.

## Spreadsheet and Google Workspace derivatives

Eligibility depends on exact source MIME, the same private metadata/ownership checks, and an **existing approved PDF derivative** for the current source version. A filename alone never is eligibility. The app will not invoke an exporter, convert files on demand, change source originals, or enable a Drive folder. Without a verified derivative these files still show an unavailable preview. A spreadsheet PDF is a fixed-format print view, not an interactive workbook or a guarantee that every sheet, range, value, layout or formula is represented.

[Google Drive API export formats](https://developers.google.com/workspace/drive/api/guides/ref-export-formats) documents PDF for Docs, Slides and Sheets, and first-sheet-only CSV/TSV for Sheets. [The Drive export method](https://developers.google.com/workspace/drive/api/reference/rest/v3/files/export) accepts an output MIME type and caps exports at 10 MB; it provides no range or page-layout parameters. The app retains its stricter 8 MiB derivative ceiling. Do not treat export format eligibility as proof of completeness or redistribution permission.

## Disabled-by-default pilot for specifically approved shared originals

Catalog sharing does not enable previews. If a DOCX/PPTX original is already privately shared to specifically vetted individuals, a separately approved pilot can opt in at most two precise Drive file versions using the server-only configuration key GOOGLE_DOCUMENT_PREVIEW_SOURCE_PILOT. Leaving this key unset retains the existing owner-only source behavior. This setting cannot create a derivative or change Drive sharing. Keep IDs, permission fingerprints and any private observations out of Git, CI logs and browser requests.

Before activation, verify the production OAuth identity by opaque Drive permission ID using Drive about.get, the existing source access and redistribution clearance, and a dedicated owner-only output folder under the **same** owner, outside catalog and private review trees. Do not grant the runtime a new Drive scope to make this work. If the runtime's existing scopes, complete ACL visibility, source ownership, or document eligibility cannot be verified, do not enroll. Record both the exact original byte hash/revision for conversion and the corresponding positive decimal Drive version used by the resolver. Having a separately owner-only folder in another Google account does not satisfy the same-credential requirement.

A configuration receipt pins the OAuth owner, source ID, positive decimal Drive version, and ordered chain of file/folder identifiers from source through the configured library to that owner's actual My Drive root. Each source entry also pins the reviewed derivative by its exact Drive ID and SHA‑256 under a derivative object with keys id and sha256. Both an exact provider checksum and a digest of the bytes immediately before delivery must match; same-name replacement or missing provider checksum fails closed. The existing two-slot, ten-second bounded media reader and 8 MiB limit remain; digest verification adds one synchronous pass over the bounded bytes, no extra retained copy, and no first byte is sent before verification. A Range request receives the full verified PDF with Accept-Ranges: none (or fails authorization/integrity); no partial bytes are served. Each chain entry pins a SHA‑256 over the verified permission snapshot: a lexicographically sorted array of `[permissionId,[role,details]]` entries (each details array contains sorted JSON strings of `[role,inherited]` for validated individual Drive file grants; absent details produce an empty array). Exact positive enrollment, ownership, version, path and ACL are verified per request. The resolver refuses missing or partial results, unknown owners/roles, groups, domains, anyone/public views, expiration, pending ownership changes, limited access and unsupported inheritance visibility. It rejects changed principal, role or inheritance details instead of accepting the new state automatically. The app still authorizes the original and enforces academic holds; the derivative's folder, ancestry and file all remain owner-only, same owner, and closed to public views.

Use only with reviewed private conversions on the approved runner. Preserve current metadata and transfer limits, and verify original download semantics plus signed-out, held, revoked and allowed rendering against real previews only after separate approval. Rollback: unset the pilot key (and if necessary the derivative folder key), leaving originals, existing catalog ACLs and derivative binaries untouched.

## Two-file admin-only Office pilot outside the catalog

This path is independent of the library pilot. It is off unless
`STUDYKARLE_ADMIN_OFFICE_PILOT` exists with exact two-file enrollment. It uses
the existing authenticated drive file page, preview reader and bounded download:
go directly to `/drive/file/private-office-bfs-docx` or
`/drive/file/private-office-bfs-pptx` as a signed-in administrator after
activation. Students cannot discover or access either file. Nothing is put in
the catalog mirror, added to search, linked in guest pages, or opened to
public sharing. The two paths are not Drive IDs. Ordinary library controls
and academic review holds remain unchanged.

The server-only receipt requires the previously verified `ownerEmail`, `rootId`,
`sourceFolderId`, `derivativeFolderId`, and `entries` with exactly one
row per slot named above. Each row pins `slot`, `sourceId`, the positive
decimal Drive `version`, `sourceSha256`, `derivative: {id, sha256}`. The runtime derives the existing ordered ACL
receipt for source, private source folder, and My Drive root only after
checking each has precisely the same verified runtime owner. The reader
then rechecks those ACL digests before delivery. Both private
folders must be owner-only direct children of the same actual My Drive root,
and cannot overlap or contain the public catalog or review trees. They are
not the configured library preview folder. The production runtime OAuth
owner, current source version and checksum, full applicable ACLs, and
exact PDF derivative are rechecked at request time. The administration
download validates the complete original bytes before returning an
attachment (maximum 256 KiB). Never place receipt values, material bytes,
or Drive IDs in the repository, publicly shared evidence, or logs.

Before activation, verify current Drive runtime ownership and permissions
in place; never broaden OAuth scopes or share either private folder.
Register the exact originals only in the verified owner-only source
folder. Use only already-verified derivative bytes; the existing reader
requires the version-derived private PDF name. Move or rename no material
without verifying the target ownership and version. Verify both mobile
and desktop preview and original download, signed-out and student denial,
absence from public listings, and invalid receipt/version denial.
To roll back, remove `STUDYKARLE_ADMIN_OFFICE_PILOT`, then verify the direct
paths no longer return metadata or bytes. No Drive asset deletion is needed.

If the hosting plan has no existing safe shell, an independent preflight can
prove ownership before uploading originals. In the protected hosting
configuration set `STUDYKARLE_ADMIN_OFFICE_STORAGE_CHECK` for at most 15
minutes. Supply `until` as an exact ISO UTC timestamp, the verified owner's
`ownerEmail`, independently verified My Drive `expectedRootId`, the existing
private output `folderId`, and precisely two
`files` entries with `id`, integer `size`, and `sha256`. This is a
one-shot read-only startup metadata check, not enrollment. It logs only a
status and checks the actual Drive identity, both approved derivative
checksums, permissions, the owner-only folder and isolation from the
catalog and review roots. Remove the setting immediately after verification.
Do not configure or use this preflight for any other assets.
