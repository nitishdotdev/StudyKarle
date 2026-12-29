"use strict";
const { isHeld } = require("./academicReviewHold");

const MAX_IMAGE = 512 * 1024;
const MAX_ENTRIES = 128;
const MAX_BYTES = 8 * 1024 * 1024;
const MAX_FLIGHTS = 8;
const TTL = 60_000;
const MISS_TTL = 10_000;

function versionOf(node) {
  const value = node?.modifiedTime || node?.modified_time;
  const time = value && new Date(value).getTime();
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}
function guestPdfThumbnailEligible(node, enabled = process.env.PUBLIC_PDF_THUMBNAILS_ENABLED === "true") {
  const id = node?.nodeId || node?.drive_id;
  return Boolean(enabled && node?.kind === "file" &&
    (node.mimeType || node.mime_type) === "application/pdf" &&
    typeof id === "string" && !isHeld(id) && versionOf(node));
}

// Never serve SVG, PDF, HTML, or mislabeled bytes as a public thumbnail.
function rasterMime(bytes) {
  if (!Buffer.isBuffer(bytes) || !bytes.length || bytes.length > MAX_IMAGE) return null;
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return "image/png";
  if (bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return "image/jpeg";
  if (bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  return null;
}

// The guest catalog uses the existing Drive-generated raster, not the PDF
// itself or the entitlement-bound private derivative. No Neon binary I/O.
function createGuestPdfThumbnail({ enabled = () => process.env.PUBLIC_PDF_THUMBNAILS_ENABLED === "true",
  load = (id, options) => require("./driveService").getThumbnail(id, options),
  now = Date.now } = {}) {
  const entries = new Map(), flights = new Map();
  let total = 0;
  function remove(key) {
    const entry = entries.get(key);
    if (entry) total -= entry.image?.bytes.length || 0;
    entries.delete(key);
  }
  function remember(key, image) {
    const size = image?.bytes.length || 0;
    while (entries.size >= MAX_ENTRIES || total + size > MAX_BYTES) remove(entries.keys().next().value);
    entries.set(key, { image, until: now() + (image ? TTL : MISS_TTL) });
    total += size;
  }
  return async function guestPdfThumbnail(id, node) {
    if (id !== (node?.nodeId || node?.drive_id) || !guestPdfThumbnailEligible(node, enabled())) return null;
    const version = versionOf(node);
    const key = id + ":" + version;
    const cached = entries.get(key);
    if (cached && cached.until > now()) return cached.image;
    if (cached) remove(key);
    if (flights.has(key)) return flights.get(key);
    if (flights.size >= MAX_FLIGHTS) return null;
    const pending = Promise.resolve().then(() => load(id, { maxBytes: MAX_IMAGE, expectedModifiedTime: version, width: 320 }))
      .then(result => {
        const mime = rasterMime(result?.buffer);
        return mime && mime === result.mimeType ? { mimeType: mime, bytes: result.buffer } : null;
      }).catch(() => null).then(image => {
        if (!guestPdfThumbnailEligible(node, enabled())) return null;
        remember(key, image);
        return image;
      }).finally(() => flights.delete(key));
    flights.set(key, pending);
    return pending;
  };
}

const guestPdfThumbnail = createGuestPdfThumbnail();
module.exports = { guestPdfThumbnailEligible, createGuestPdfThumbnail, guestPdfThumbnail };
