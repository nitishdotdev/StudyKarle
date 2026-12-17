import { driveFormatLabel } from "./driveFormat.mjs";

// Empty on purpose. Add only independently created artwork explicitly
// approved for public distribution. Never add a Drive page/image or payment.
const publicCovers = Object.freeze(Object.create(null));

export function approvedCardCover(file, manifest = publicCovers) {
  if (!file || file.kind !== "file" || typeof file.nodeId !== "string" ||
      file.protected === true || file.held === true || !Object.hasOwn(manifest, file.nodeId)) return null;
  const art = manifest[file.nodeId];
  if (!art || art.approval !== "independent-public-artwork" || art.mimeType !== file.mimeType ||
      !/^[a-z0-9][a-z0-9-]{0,48}\.[a-f0-9]{8,64}$/.test(art.asset || "")) return null;
  const path = "/catalog/covers/" + art.asset;
  return { src: path + "-320.webp", srcSet: path + "-160.webp 160w, " + path + "-320.webp 320w" };
}

const groups = new Map([
  ["DOCX", "document"], ["DOC", "document"], ["Google Docs", "document"],
  ["PPTX", "slides"], ["PPT", "slides"], ["Google Slides", "slides"],
  ["XLSX", "table"], ["XLS", "table"], ["Google Sheets", "table"], ["CSV", "table"],
  ["JPEG", "image"], ["PNG", "image"], ["WebP", "image"], ["GIF", "image"],
  ["Text", "document"],
]);

export function cardVisual(mimeType) {
  const label = driveFormatLabel(mimeType);
  return { label, kind: groups.get(label) || (label === "PDF" ? "pdf" : "file") };
}
