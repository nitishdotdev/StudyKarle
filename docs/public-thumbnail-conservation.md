# StudyKarle public thumbnail conservation

Anonymous catalog cards use a generic first-party illustration instead of reading
Neon thumbnail blobs or fetching Drive files. The thumbnail API still checks the
academic hold and catalog ancestry on every call, and is not shared-cacheable.
Signed-in users' authorized artwork, gated PDF routes and payments are unchanged.

The anonymous **root catalog metadata only** is retained for up to 15 seconds
(512 KiB of serialized payload per process); file/folder requests only share
identical reads already in flight, never previously settled access decisions.
Search terms, identities, thumbnails, payments and private data are not cached.
No added service or plan is required.

## Optional Cloudinary pilot (disabled until separately approved)

The current implementation uses immutable, pre-optimized `160w` and `320w`
WebP derivatives behind same-site, no-store redirects. No uploader, SDK,
on-the-fly transformation, bucket, provider login, or credential is required.
The app never reads Neon image blobs or Drive file bytes for guest images.
A width lookup can coalesce only while it is in flight and is never stored
as a permission decision. Browsers and the CDN reuse identical public URLs.

### Review, stage and roll back one asset

1. Confirm that the intended Free product environment belongs to the owner,
   check its rolling usage, and leave its spending controls unchanged.
   A dedicated namespace is not a separate quota, environment or ACL. Never
   reuse HavenNest assets, keys or product configuration.
2. Select **one artifact that is actually public and not paid, private, held or
   personal**, with redistribution/derivative permission and an explicit
   approved source version. Every recognized StudyKarle Year 1–4 hierarchy is
   gated even though guests may see catalog metadata; no image from those
   hierarchies is eligible. Existing signed-in private thumbnail delivery is
   unchanged. No past-paper scans or rights-uncertain covers go here.
3. After storage and content approval, re-encode only the cleared first page
   locally to 160- and 320-pixel-wide WebPs, preserving the page framing and
   stripping source metadata. Verify format, image dimensions, visual
   integrity, positive encoded size (up to 32 KiB at 160w or 80 KiB at
   320w), and SHA-256 of **each** derivative. In dynamic-folder mode set
   both the storage `asset_folder` and delivery `public_id_prefix` to
   `studykarle/public-thumbnails` (or use the equivalent full public ID).
   Upload each derivative as WebP with leaf
   `<64-character-derivative-sha256>-<160-or-320>`, independently verify the
   returned delivery version, and do not overwrite an existing asset.
4. Prepare one private Render JSON receipt in
   `PUBLIC_THUMBNAIL_ASSET_MANIFEST` and the verified account name in
   `PUBLIC_THUMBNAIL_CLOUD_NAME`. Keep `PUBLIC_THUMBNAIL_CDN_ENABLED` absent
   or false during preparation. No delivery API key or secret goes in Render,
   Vercel, the browser, or Git. Invalid JSON, an incomplete receipt or an
   empty list disables all CDN thumbnails. A sample structure with dummy
   values follows:

   ```json
   [{
     "nodeId": "synthetic-file",
     "parentId": "synthetic-folder",
     "mimeType": "application/pdf",
     "sizeBytes": 1234,
     "modifiedTime": "2026-12-16T12:00:00.000Z",
     "approval": "explicit-public-first-page",
     "assets": {
       "160": {"version":"v123","sizeBytes":32000,"sha256":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"},
       "320": {"version":"v124","sizeBytes":80000,"sha256":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"}
     }
   }]
   ```

   The timestamp, byte length, MIME and parent bind the receipt to the exact
   **indexed** source version. This does not query an unsynced source; wait
   for source index synchronization and compare the owner-reviewed source
   checksum before uploading. Keep source/derivative review records outside
   Git. CDN IDs contain only derivative digests and width, no source names,
   Drive IDs or identities.
5. After release approval, enable only for one cleared item, check fallback,
   both expected image URLs, unchanged access restriction, no referrer,
   layout and width selection. Test mobile and desktop, and measured credits
   and Neon transfer before adding any items. Start with at most one item.
   At 60% combined rolling credit use, hold expansion. At 75%, turn StudyKarle
   delivery off until the owner reviews the budget. These are operator
   thresholds, not automated provider quota enforcement; shared credits
   cannot be isolated by folder. Do not add paid capacity, auto-upgrade or
   automatically delete any assets. Existing generic/format fallback
   remains for missing, failed or ineligible thumbnails.
6. For rollback, turn the switch off/remove the receipt. For removal of an
   already public derivative also delete/invalidate its two exact Cloudinary
   assets with owner approval; the app switch cannot revoke copies of a public
   image or erase browser caches. Never publish material that must be revocable
   as private content.

### Payment screenshots are not part of the pilot

Keep current admin-only access. A dated Cloudinary **authenticated** URL is
still a bearer link; it cannot enforce StudyKarle session revocation by itself.
An equivalent alternative would require private storage, backend enforcement
on every request through a non-cacheable authenticated proxy, verified
retention/deletion and scoped credentials, and validated provider budget.
Token/cookie access controls are paid features per the provider docs, and
this candidate does not change storage, migration, permissions, payment,
or proof viewing.

Official references: [dynamic folders](https://cloudinary.com/documentation/folder_modes),
[media access controls](https://cloudinary.com/documentation/control_access_to_media),
[credit accounting](https://cloudinary.com/documentation/developer_onboarding_faq_credits).
