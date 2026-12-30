"use strict";
const { isHeld } = require("./academicReviewHold");
const { isProtectedNode } = require("./yearScopeService");

const MAX_IMAGE = 512 * 1024;
const MAX_ENTRIES = 128;
const MAX_BYTES = 8 * 1024 * 1024;
const MAX_FLIGHTS = 8;
const TTL = 60_000;
const MISS_TTL = 10_000;
const LOAD_TIMEOUT = 10_000;
const validId = (id) => typeof id === "string" && /^[A-Za-z0-9_-]{1,200}$/.test(id);
const EMPTY = Object.freeze(Object.create(null));

// An explicit, private version-bound clearance is required, not merely catalog visibility.
function parseGuestThumbnailManifest(raw) {
  if (typeof raw !== "string" || !raw || raw.length > 32768) return EMPTY;
  try {
    const rows = JSON.parse(raw), result = Object.create(null);
    if (!Array.isArray(rows) || rows.length > 50) return EMPTY;
    for (const row of rows) {
      if (!row || !validId(row.nodeId) || !validId(row.parentId) || Object.hasOwn(result, row.nodeId) ||
          row.approval !== "explicit-public-first-page" || !Number.isSafeInteger(row.sizeBytes) || row.sizeBytes <= 0 ||
          typeof row.modifiedTime !== "string" || versionOf(row) !== row.modifiedTime) return EMPTY;
      result[row.nodeId] = Object.freeze({ parentId: row.parentId, sizeBytes: row.sizeBytes, modifiedTime: row.modifiedTime });
    }
    return Object.freeze(result);
  } catch { return EMPTY; }
}
const manifest = parseGuestThumbnailManifest(process.env.PUBLIC_GUEST_PDF_THUMBNAIL_MANIFEST);
const guestEnabled = () => process.env.PUBLIC_PDF_THUMBNAILS_ENABLED === undefined || process.env.PUBLIC_PDF_THUMBNAILS_ENABLED === "true";

function versionOf(node) {
  const value = node?.modifiedTime || node?.modified_time;
  const time = value && new Date(value).getTime();
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}
function guestPdfThumbnailEligible(node, enabled = guestEnabled(), receipts = manifest) {
  const id = node?.nodeId || node?.drive_id;
  if (!enabled || node?.kind !== "file" || (node.mimeType || node.mime_type) !== "application/pdf" ||
      !validId(id) || isHeld(id) || node.held === true || node.protected === true ||
      isProtectedNode(node) || !Object.hasOwn(receipts, id)) return false;
  const receipt = receipts[id];
  return (node.parentNodeId || node.parent_drive_id) === receipt.parentId &&
    Number(node.sizeBytes ?? node.size_bytes) === receipt.sizeBytes &&
    versionOf(node) === receipt.modifiedTime;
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
function createGuestPdfThumbnail({ enabled = guestEnabled, receipts = manifest,
  load = (id, options) => require("./guestThumbnailProvider").getGuestThumbnail(id, options),
  now = Date.now, deadlineMs = LOAD_TIMEOUT } = {}) {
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
    if (id !== (node?.nodeId || node?.drive_id) || !guestPdfThumbnailEligible(node, enabled(), receipts)) return null;
    const version = versionOf(node);
    const key = id + ":" + version;
    const cached = entries.get(key);
    if (cached && cached.until > now()) return cached.image;
    if (cached) remove(key);
    if (flights.has(key)) return flights.get(key);
    if (flights.size >= MAX_FLIGHTS) return null;
    const controller = new AbortController();
    let timer;
    const deadline = new Promise(resolve => {
      timer = setTimeout(() => { controller.abort(); resolve(null); }, deadlineMs);
    });
    const upstream = Promise.resolve().then(() => load(id, { maxBytes: MAX_IMAGE, expectedModifiedTime: version,
      expectedParentId: receipts[id].parentId, expectedSizeBytes: receipts[id].sizeBytes, width: 320, signal: controller.signal }));
    const pending = Promise.race([upstream, deadline])
      .then(result => {
        const mime = rasterMime(result?.buffer);
        return mime && mime === result.mimeType ? { mimeType: mime, bytes: result.buffer } : null;
      }).catch(() => null).then(image => {
        if (controller.signal.aborted || !guestPdfThumbnailEligible(node, enabled(), receipts)) return null;
        remember(key, image);
        return image;
      }).finally(() => { clearTimeout(timer); controller.abort(); flights.delete(key); });
    flights.set(key, pending);
    return pending;
  };
}

const guestPdfThumbnail = createGuestPdfThumbnail();
module.exports = { rasterMime, parseGuestThumbnailManifest, guestPdfThumbnailEligible, createGuestPdfThumbnail, guestPdfThumbnail };
