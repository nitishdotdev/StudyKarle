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

## Optional Cloudinary pilot (disabled)

1. Check rolling credits for the existing account. Separate folders are not
   separate quotas. Do not activate auto-upgrades. Leave disabled if HavenNest
   headroom or folder permissions cannot be verified.
2. Use a separate StudyKarle folder and least-privilege, folder-limited uploader
   where supported; do not reuse HavenNest keys or a production administrator
   credential. No delivery API key or secret is required in StudyKarle.
3. Manually upload one independently created, intentionally public WebP (up to
   320×420) under public IDs `studykarle/public-thumbnails/<slug>`. For dynamic
   folders, explicitly set the public ID prefix. Never upload Drive previews,
   PDF content, names/IDs of students, screenshots, account data or payment proof.
4. Add the exact eligible catalog-to-asset mapping to the reviewed code manifest
   with its version. Enable only after QA: Render
   `PUBLIC_THUMBNAIL_CLOUD_NAME` and `PUBLIC_THUMBNAIL_CDN_ENABLED=true`.
   No client secret or account credential. Missing/invalid config stays local.
5. Open a single pilot card, verify the exact transformed HTTPS WebP and local
   fallback, then measure actual platform usage before another small batch.
   Revert the switch to false if delivery breaks or the combined budget approaches
   the agreed threshold. No automatic migrations are configured.

Read the official [image transformation docs](https://cloudinary.com/documentation/image_transformations)
and [credit accounting](https://cloudinary.com/documentation/developer_onboarding_faq_credits)
before activation. Neon remains the authoritative store for content metadata,
accounts and payments. Usage and cost savings must be measured after release.
