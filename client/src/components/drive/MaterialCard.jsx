import React, { useState } from "react";
import { Link } from "react-router-dom";
import { approvedCardCover } from "../../utils/catalogCardVisuals.mjs";
import CardFormatMark from "./CardFormatMark";
import { formatBytes } from "../../utils/formatBytes";
import { publicThumbnailUrl, publicThumbnailSrcSet } from "../../api/publicLibraryApi";
import useVisibleDriveThumbnail from "../../hooks/useVisibleDriveThumbnail";
import useVisiblePublicThumbnail from "../../hooks/useVisiblePublicThumbnail";

// Props let the same card serve signed-in students (drive endpoints) and
// guests (public endpoints) without a second implementation:
//   href         - destination for the card itself (defaults to the student file page)
//   detailsHref  - optional secondary "Resource details" link (public SEO page)
//   thumbnailUrl - public thumbnail URL; skips the authenticated image request
//   onSelect     - called when the card is opened (used for recently viewed)
export default function MaterialCard({ file, href, detailsHref, thumbnailUrl, onSelect }) {
  if (!thumbnailUrl && file.hasGuestThumbnail) thumbnailUrl = publicThumbnailUrl(file);
  const cover = approvedCardCover(file);
  const authed = useVisibleDriveThumbnail(thumbnailUrl || cover || file.canPreview === false ? null : file.nodeId);
  const deferredPublic = Boolean(thumbnailUrl && !cover && file.hasGuestThumbnail === true && file.hasCdnThumbnail !== true);
  const guest = useVisiblePublicThumbnail(deferredPublic ? thumbnailUrl : null);
  const [failedSrc, setFailedSrc] = useState(null);

  const preferredSrc = cover?.src || (deferredPublic ? guest.src : thumbnailUrl) || authed.src;
  const src = preferredSrc === failedSrc ? null : preferredSrc;
  const srcSet = src === cover?.src ? cover?.srcSet : publicThumbnailSrcSet(file, src);

  const card = (
    <Link
      to={href || "/drive/file/" + file.nodeId}
      onClick={onSelect ? function () { onSelect(file); } : undefined}
      className="group bg-white rounded-xl border border-border-subtle shadow-sm hover:shadow-md transition-all overflow-hidden flex flex-col"
    >
      <div ref={deferredPublic ? guest.ref : thumbnailUrl || cover ? undefined : authed.ref} className="relative bg-surface-low aspect-[3/4] overflow-hidden">
        {!src || src === "/catalog-thumbnail.svg" ? (
          <div className="relative w-full h-full flex flex-col items-center justify-center gap-2 text-primary">
            {src === "/catalog-thumbnail.svg" ? (
              <img src={src} alt="" width="320" height="420" loading="lazy" decoding="async"
                className="absolute inset-0 w-full h-full object-cover pointer-events-none" />
            ) : null}
            <div className="relative"><CardFormatMark mimeType={file.mimeType} /></div>
          </div>
        ) : (
          <>
          <img
            src={src}
            srcSet={srcSet}
            sizes={srcSet ? "(max-width: 639px) 46vw, 240px" : undefined}
            alt=""
            width="320"
            height="420"
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setFailedSrc(src)}
            className="w-full h-full object-cover object-top"
          />
          <div className="pointer-events-none absolute bottom-2 left-2">
            <CardFormatMark mimeType={file.mimeType} compact />
          </div>
          </>
        )}
      </div>
      <div className="p-4 flex-1 flex flex-col gap-1">
        <h4 className="font-headline-sm text-headline-sm text-text-primary group-hover:text-primary transition-colors line-clamp-2">
          {file.name}
        </h4>
        <p className="text-body-sm text-text-muted mt-auto">
          {file.sizeBytes ? formatBytes(file.sizeBytes) : ""}
        </p>
      </div>
    </Link>
  );

  if (!detailsHref) {
    return card;
  }

  return (
    <div className="flex flex-col gap-2">
      {card}
      <Link to={detailsHref} className="px-1 text-sm text-primary underline">
        Resource details
      </Link>
    </div>
  );
}
