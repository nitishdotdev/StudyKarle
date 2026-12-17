import React from "react";
import { cardVisual } from "../../utils/catalogCardVisuals.mjs";

const art = {
  document: ["bg-sky-100 text-sky-900", "M6 3h8l4 4v14H6z M14 3v5h4 M9 12h6m-6 4h6"],
  slides: ["bg-orange-100 text-orange-900", "M3 4h18v13H3z M12 17v4m-4 0h8 M8 12l3-3 3 2 2-2"],
  table: ["bg-emerald-100 text-emerald-900", "M3 4h18v16H3z M3 9h18M3 14h18M10 9v11m6-11v11"],
  image: ["bg-violet-100 text-violet-900", "M3 4h18v16H3z M3 17l6-6 4 4 3-3 5 5 M15 8h.1"],
};

export default function CardFormatMark({ mimeType, compact = false }) {
  const { label, kind } = cardVisual(mimeType);
  const [color, path] = art[kind] || ["bg-white/90 text-primary", null];
  return (
    <div className={color + " flex items-center rounded-lg px-3 py-2 " + (compact ? "gap-1.5" : "flex-col gap-2")}>
      {path ? (
        <svg aria-hidden="true" width={compact ? 16 : 32} height={compact ? 16 : 32}
          viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d={path} />
        </svg>
      ) : (
        <span className={"material-symbols-outlined " + (compact ? "text-[16px]" : "text-[36px]")}
          data-catalog-symbol={kind === "pdf" ? "picture_as_pdf" : "description"} aria-hidden="true">
          {kind === "pdf" ? "picture_as_pdf" : "description"}
        </span>
      )}
      <span className="text-label-sm font-semibold uppercase tracking-wide">{label}</span>
    </div>
  );
}
