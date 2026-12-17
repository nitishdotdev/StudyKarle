import React, { useState } from "react";
import { Link } from "react-router-dom";
import { driveFormatLabel } from "../../utils/driveFormat.mjs";
import { formatBytes } from "../../utils/formatBytes";
import useVisibleDriveThumbnail from "../../hooks/useVisibleDriveThumbnail";

// Props let the same card serve signed-in students (drive endpoints) and
// guests (public endpoints) without a second implementation:
//   href         - destination for the card itself (defaults to the student file page)
//   detailsHref  - optional secondary "Resource details" link (public SEO page)
//   thumbnailUrl - public thumbnail URL; skips the authenticated image request
//   onSelect     - called when the card is opened (used for recently viewed)
export default function MaterialCard({ file, href, detailsHref, thumbnailUrl, onSelect }) {
  const authed = useVisibleDriveThumbnail(thumbnailUrl ? null : file.nodeId);
  const [publicFailed, setPublicFailed] = useState(false);

  const src = thumbnailUrl ? (publicFailed ? null : thumbnailUrl) : authed.src;

  const card = (
    <Link
      to={href || "/drive/file/" + file.nodeId}
      onClick={onSelect ? function () { onSelect(file); } : undefined}
      className="group bg-white rounded-xl border border-border-subtle shadow-sm hover:shadow-md transition-all overflow-hidden flex flex-col"
    >
      <div ref={thumbnailUrl ? undefined : authed.ref} className="relative bg-surface-low aspect-[3/4] overflow-hidden">
        {!src || src === "/catalog-thumbnail.svg" ? (
          <div className="relative w-full h-full flex flex-col items-center justify-center gap-2 text-primary">
            {src === "/catalog-thumbnail.svg" ? (
              <img src={src} alt="" width="320" height="420" loading="lazy" decoding="async"
                className="absolute inset-0 w-full h-full object-cover pointer-events-none" />
            ) : null}
            <div className="relative flex flex-col items-center gap-2 rounded-lg bg-white/90 px-3 py-2">
            <span className="material-symbols-outlined text-[36px]" data-catalog-symbol={file.mimeType === "application/pdf" ? "picture_as_pdf" : "description"} aria-hidden="true">
              {file.mimeType === "application/pdf" ? "picture_as_pdf" : "description"}
            </span>
            <span className="text-label-sm font-semibold uppercase tracking-wide">{driveFormatLabel(file.mimeType)}</span>
            </div>
          </div>
        ) : (
          <img
            src={src}
            alt=""
            width="320"
            height="420"
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={thumbnailUrl ? function () { setPublicFailed(true); } : undefined}
            className="w-full h-full object-cover object-top"
          />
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
