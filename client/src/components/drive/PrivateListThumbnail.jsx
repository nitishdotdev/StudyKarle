import React, { useState } from "react";
import useVisibleDriveThumbnail from "../../hooks/useVisibleDriveThumbnail";

// Opaque server eligibility is only a hint. The private-only endpoint
// independently checks live access/receipts and cannot fall back to Neon.
export default function PrivateListThumbnail({ nodeId, eligible, className, children }) {
  const { ref, src } = useVisibleDriveThumbnail(eligible ? nodeId : null, { privateOnly: true });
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
