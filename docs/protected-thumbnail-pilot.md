# Protected PDF thumbnail pilot (off by default)

The signed-in thumbnail endpoint can serve an explicitly enrolled PDF's 160px and
320px first-page WebPs from private My Drive via the existing server-side Drive
credential. It never returns a storage URL or ID. Existing file, entitlement and
review-hold checks run before private caching or media reads. A valid receipt
skips the legacy Neon binary SELECT and UPSERT. The public Cloudinary catalog and
worksheet are unchanged. This does not enable guest access to protected covers.

## Operator checklist before separate activation

1. Choose one available, rights-cleared pilot source. Do not choose a resource on
   a review hold or download an inventory. Reuse an already-authorized first-page
   image if verified; otherwise in an isolated, network-disabled, capped process,
   rasterize only page 1 of that approved version and make 160px and 320px WebP
   copies. Strip metadata. Record the exact source parent's ID and Drive source
   `version` / canonical UTC `modifiedTime`. Do not write to the original.
2. Use a dedicated, owner-only folder directly under the authorized Drive owner's
   My Drive root, separate from the academic library, Office previews, and review
   folders. Confirm that the existing backend Drive credential can read metadata,
   list permissions, and read the two private children without requesting broad
   new access. Check the existing project’s [Drive API quota and billing status](https://developers.google.com/workspace/drive/api/guides/quotas) and available storage; do not enable billing or widen scopes. Upload only the two approved derivatives as private children.
   Check the Drive metadata SHA-256 against the actual derivative, byte count, width (160 or 320), a single static frame (maximum height 1280px),
   and viewer legibility on copies.
3. Set these separately on the backend; never commit real Drive IDs or receipts:
   - `PRIVATE_THUMBNAIL_DRIVE_ENABLED=true` (single pilot only).
   - `PRIVATE_THUMBNAIL_DRIVE_FOLDER_ID`: private derivative folder.
   - `PRIVATE_THUMBNAIL_ASSET_MANIFEST`: JSON array of up to 20 explicit receipts.
     The entry has `sourceId`, `parentId`, ISO `modifiedTime`, string
     `driveVersion`, and `assets` containing keys `160` and `320`. Each asset
     has `driveId`, integer `sizeBytes`, and SHA-256 `sha256`. Per-variant byte
     ceilings are 32 KiB and 80 KiB. Do not use any public CDN for protected bytes.
4. Compare signed-out, non-entitled, entitled, and admin requests. Verify WebP
   widths and first-page appearance on mobile and desktop, recheck after access
   revocation, and confirm no public redirect, persistent browser cache or
   binary query for the enrolled request. Check Drive and Render load before
   expanding, including Drive metadata/permission calls and OAuth reservations. Measure Neon transfer separately; do not infer savings from the
   fixture test.

Cache hits stay behind fresh application authorization and the bounded in-memory
cache remains keyed by source revision and width. Every enrolled response
rechecks current Drive source version and derivative/folder privacy (including
on warm-byte hits), plus the static image limits and expected SHA-256. The
thumbnail lane allows at most two upstream operations and gives each whole
operation a five-second deadline, without borrowing document-preview slots. Eligible
receipt failures return the placeholder; they do not fall back to fetching a
Neon binary. If the mirrored source no longer matches the receipt, the previous
legacy thumbnail policy applies until a new approved receipt is installed.

Rollback: switch off `PRIVATE_THUMBNAIL_DRIVE_ENABLED` and restore the previous
backend configuration. The existing authorized thumbnail lane is unchanged.
Nothing deletes old binary rows, changes Cloudinary, or exposes private assets.

## Search and Saved lists (separate opt-in)
`PRIVATE_LIST_THUMBNAILS_ENABLED=true` is a separate gate, off unless set.
The existing authenticated Search and Saved responses expose only an opaque
eligibility boolean for authorized, version-matched private receipts. A decoded
cover requires viewport visibility, the live session, and a new server-side
access check. Offline Saved results never request thumbnails. A stale or
unavailable receipt shows the existing icon without a legacy Neon binary read.
Enable only after the one-item real pilot demonstrates acceptable capacity for
visible list traffic. Revert by unsetting this list gate; grid delivery is
unchanged. No new access is granted to public or unentitled users.
