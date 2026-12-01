import React from "react";
import MaterialCard from "./MaterialCard";

// Optional resolvers let callers (student or guest dashboard) choose link and
// thumbnail targets per file. Without them, students get their default routes.
export default function MaterialGrid({ files, hrefFor, detailsHrefFor, thumbnailFor, onSelect }) {
  if (!files || files.length === 0) {
    return null;
  }
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-gutter">
      {files.map(function (file) {
        return (
          <MaterialCard
            key={file.nodeId}
            file={file}
            href={hrefFor ? hrefFor(file) : undefined}
            detailsHref={detailsHrefFor ? detailsHrefFor(file) : undefined}
            thumbnailUrl={thumbnailFor ? thumbnailFor(file) : undefined}
            onSelect={onSelect}
          />
        );
      })}
    </div>
  );
}
