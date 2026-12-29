# Guest PDF thumbnail parity

Enable `PUBLIC_PDF_THUMBNAILS_ENABLED=true` on the backend only after the owner explicitly approves public first-page thumbnail visibility and clears affected content. Default off. This is a separate policy from full document access and does not change the payment gate, review holds, authentication, private Office previews or downloads.

The public catalog advertises only versioned PDF thumbnails; the existing public UUID route checks catalog membership and academic review hold before serving a bounded Drive-generated raster, never PDF bytes or signed storage URLs. It does not use Neon thumbnail blobs or private thumbnail receipts. An in-memory cache caps entries, bytes, concurrency and TTL; unavailable images fall back to the existing placeholder. Existing per-IP public API limits remain active.

Deploy backend then frontend, test signed-out thumbnails in folder listings and resource details, full-PDF rejection, hold rejection, stale sources, failed fetches and mobile lazy loading. Monitor Render and Drive traffic and Neon metadata transfer. Disable the flag for rollback. No new paid services required. Public images may be copied by viewers; do not enable for content that must remain private.
