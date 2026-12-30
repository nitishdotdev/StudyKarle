const { assertReadable } = require("./academicReviewHold");
const driveThumbnailModel = require("../models/driveThumbnailModel");
const driveService = require("./driveService");
const logger = require("../utils/logger");
const { createPrivateThumbnailDelivery } = require("./privateThumbnailDelivery");
const privateDelivery = createPrivateThumbnailDelivery();

const PLACEHOLDER_SVG = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="420" viewBox="0 0 320 420">' +
    '<rect width="320" height="420" fill="#F8FAFC"/>' +
    '<rect x="36" y="40" width="248" height="340" rx="8" fill="#FFFFFF" stroke="#E2E8F0"/>' +
    '<rect x="60" y="72" width="200" height="12" rx="6" fill="#CBD5E1"/>' +
    '<rect x="60" y="100" width="160" height="12" rx="6" fill="#E2E8F0"/>' +
    '<rect x="60" y="128" width="180" height="12" rx="6" fill="#E2E8F0"/>' +
    '<text x="160" y="250" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="14" fill="#004AC6">PDF</text>' +
    "</svg>"
);

function cacheFresh(row, node) {
  if (!row) return false;
  if (!node?.modified_time || !row.source_modified_time) return false;
  return new Date(row.source_modified_time).getTime() === new Date(node.modified_time).getTime();
}

// This cache stores only resource bytes, never authorization. Every caller
// must check its current scope before requesting the resource.
const hot = new Map();
const flights = new Map();
const MAX_ENTRIES = 32;
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_IMAGE = 512 * 1024;
const TTL = 30_000;
let heldBytes = 0;

function remove(key) {
  const entry = hot.get(key);
  clearTimeout(entry.timer);
  heldBytes -= entry.image.bytes.length;
  hot.delete(key);
}
function remember(key, image) {
  if (!image.versioned || !Buffer.isBuffer(image.bytes) || !image.bytes.length ||
      image.bytes.length > MAX_IMAGE || !/^image\/(?:png|jpeg|webp|gif)$/.test(image.mimeType)) return;
  while (hot.size >= MAX_ENTRIES || heldBytes + image.bytes.length > MAX_BYTES) {
    remove(hot.keys().next().value);
  }
  const timer = setTimeout(() => remove(key), TTL);
  timer.unref();
  hot.set(key, { image, until: Date.now() + TTL, timer });
  heldBytes += image.bytes.length;
}

// Metadata only: do not probe Drive or the legacy binary cache for list rows.
function hasPrivateListThumbnail(node, decision) {
  return process.env.PRIVATE_LIST_THUMBNAILS_ENABLED === "true" &&
    decision?.canPreview === true && Boolean(privateDelivery.match(node, 160));
}

// Opt-in catalog-wide first-page artwork. No filename, PDF byte-size or payment filter.
// Public callers must independently verify current library membership before reading.
function sharedPublicPdfEligible(node) {
  const modified = node?.modifiedTime || node?.modified_time;
  return process.env.PUBLIC_SHARED_PDF_THUMBNAILS_ENABLED === "true" &&
    process.env.PUBLIC_PDF_THUMBNAILS_ENABLED !== "false" && node?.kind === "file" &&
    (node.mimeType || node.mime_type) === "application/pdf" &&
    !!modified && Number.isFinite(new Date(modified).getTime());
}

async function getThumbnail(node, width = 320, { privateOnly = false, publicOnly = false } = {}) {
  assertReadable(node.drive_id);
  const version = node.modified_time && new Date(node.modified_time).getTime();
  // Public artwork uses the ordinary versioned Neon/Drive cache, never the
  // separately enrolled private derivative store.
  if (publicOnly && (privateOnly || !sharedPublicPdfEligible(node))) return placeholder();
  const receipt = publicOnly ? null : privateDelivery.match(node, width);
  // A stale or absent list receipt must never trigger a legacy binary fetch.
  if (privateOnly && (process.env.PRIVATE_LIST_THUMBNAILS_ENABLED !== "true" || !receipt || !Number.isFinite(version))) {
    return placeholder();
  }
  if (!Number.isFinite(version)) return loadThumbnail(node);
  const key = node.drive_id + ":" + version + (receipt ? ":private:" + width : "");
  let entry = hot.get(key);
  if (entry && entry.until <= Date.now()) {
    remove(key);
    entry = null;
  }
  if (entry && !receipt) return entry.image;
  if (flights.has(key)) return flights.get(key);
  if (flights.size >= MAX_ENTRIES) return receipt || publicOnly ? placeholder() : loadThumbnail(node);
  const load = receipt ? privateDelivery.read(receipt, entry?.image.bytes) : loadThumbnail(node);
  const pending = load.then(image => {
    if (!image && hot.has(key)) remove(key);
    // Keep the original expiry when revalidating warm bytes.
    if (image && !entry) remember(key, image);
    return image || placeholder();
  }).finally(() => flights.delete(key));
  flights.set(key, pending);
  return pending;
}

async function loadThumbnail(node) {
  try {
    const cached = await driveThumbnailModel.findByDriveId(node.drive_id, node.modified_time);
    if (cacheFresh(cached, node)) {
      return {
        mimeType: cached.mime_type,
        bytes: cached.bytes,
        versioned: Boolean(node.modified_time && cached.source_modified_time &&
          new Date(node.modified_time).getTime() === new Date(cached.source_modified_time).getTime()),
      };
    }
  } catch (err) {
    logger.error("Thumbnail cache read failed for " + node.drive_id, err);
  }

  if (typeof driveService.getThumbnail === "function") {
    try {
      const fetched = await driveService.getThumbnail(node.drive_id, {
        maxBytes: MAX_IMAGE,
        expectedModifiedTime: node.mime_type === "application/pdf" ? node.modified_time : undefined,
      });
      if (fetched && fetched.buffer) {
        let versioned = false;
        try {
          await driveThumbnailModel.upsert({
            drive_id: node.drive_id,
            mime_type: fetched.mimeType || "image/png",
            bytes: fetched.buffer,
            source_modified_time: node.modified_time || null,
          });
          versioned = Boolean(node.modified_time &&
            Number.isFinite(new Date(node.modified_time).getTime()));
        } catch (err) {
          logger.error("Thumbnail cache write failed", err);
        }
        return {
          mimeType: fetched.mimeType || "image/png",
          bytes: fetched.buffer,
          versioned,
        };
      }
    } catch (err) {
      logger.error("Drive thumbnail fetch failed for " + node.drive_id, err);
    }
  }

  return placeholder();
}

function placeholder() {
  return { mimeType: "image/svg+xml", bytes: PLACEHOLDER_SVG };
}

module.exports = {
  getThumbnail,
  sharedPublicPdfEligible,
  hasPrivateListThumbnail,
  PLACEHOLDER_SVG,
};
