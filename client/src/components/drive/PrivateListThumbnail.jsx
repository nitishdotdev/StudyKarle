import React, { useState } from "react";
import useVisibleDriveThumbnail from "../../hooks/useVisibleDriveThumbnail";

import useVisiblePublicThumbnail from "../../hooks/useVisiblePublicThumbnail";
import { publicThumbnailUrl } from "../../api/publicLibraryApi";
export default function PrivateListThumbnail({ nodeId, eligible, approved, modifiedTime, className, children }) {
  const guest = useVisiblePublicThumbnail(approved ? publicThumbnailUrl({
    nodeId, modifiedTime, hasGuestThumbnail: true,
  }) : null);
  const restricted = useVisibleDriveThumbnail(!approved && eligible ? nodeId : null, { privateOnly: true });
  const { ref, src } = approved ? guest : restricted;
  const [failedSrc, setFailedSrc] = useState(null);
  return (
    <div ref={ref} className={"relative overflow-hidden " + className} aria-hidden="true">
      {src && src !== failedSrc ? (
        <img src={src} alt="" loading="lazy" decoding="async"
          className="absolute inset-0 h-full w-full object-cover object-top"
          onError={() => setFailedSrc(src)} />
      ) : children}
    </div>
  );
}
