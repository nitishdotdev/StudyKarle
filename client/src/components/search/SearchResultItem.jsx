import React from "react";
import { Link } from "react-router-dom";
import PrivateListThumbnail from "../drive/PrivateListThumbnail";
import { formatBytes } from "../../utils/formatBytes";
import { formatDate } from "../../utils/formatDate";

function resultHref(item) {
  if (item.href) return item.href;
  if (item.source === "drive") {
    return item.kind === "folder"
      ? "/drive/folder/" + item.nodeId
      : "/drive/file/" + item.nodeId;
  }
  return "/notes/" + item.id;
}

function resultKey(item) {
  if (item.source === "drive") return "drive-" + item.nodeId;
  return "note-" + item.id;
}

export default function SearchResultItem({ item }) {
  const isFolder = item.kind === "folder";
  const pathLabel = item.path || item.subjectName || "";
  const size = item.sizeBytes != null ? item.sizeBytes : item.size_bytes;
  const when = item.modifiedTime || item.created_at;

  return (
    <article
      data-search-key={resultKey(item)}
      className="flex min-w-0 items-start gap-3 rounded-xl border border-border-subtle bg-white p-3 sm:items-center sm:p-4"
    >
      <PrivateListThumbnail
        nodeId={item.nodeId}
        approved={item.source === "drive" && item.hasGuestThumbnail === true}
        modifiedTime={item.modifiedTime}
        eligible={item.source === "drive" && item.canPreview === true && item.hasPrivateThumbnail === true}
        className={"flex h-10 w-10 shrink-0 items-center justify-center rounded-lg " +
          (isFolder ? "bg-indigo-50 text-indigo-600" : "bg-error-container/30 text-error")}
      >
        <span className="material-symbols-outlined">{isFolder ? "folder" : "picture_as_pdf"}</span>
      </PrivateListThumbnail>

      <div className="min-w-0 flex-1">
        <h3 className="break-words font-semibold text-text-primary">{item.title}</h3>
        {pathLabel ? <p className="break-words text-body-sm text-text-secondary">{pathLabel}</p> : null}
        <p className="mt-1 text-body-sm text-text-muted">
          {[item.page_count && item.page_count + " pages", !isFolder && size != null && formatBytes(size), when && formatDate(when)]
            .filter(Boolean).join(" · ")}
        </p>
        <Link
          to={resultHref(item)}
          className="inline-flex min-h-[44px] items-center font-semibold text-primary hover:underline"
          aria-label={(isFolder ? "Open folder " : "Preview ") + item.title}
        >
          {isFolder ? "Open folder" : "Preview"}
        </Link>
      </div>
    </article>
  );
}
