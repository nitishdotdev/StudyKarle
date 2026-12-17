"use strict";

const { isHeld } = require("./academicReviewHold");
const { isProtectedNode } = require("./yearScopeService");

const CLOUDINARY_ORIGIN = "https://res.cloudinary.com";
const NAMESPACE = "studykarle/public-thumbnails";
const MAX_ENTRIES = 50;
const MAX_DERIVATIVE_BYTES = Object.freeze({ 160: 32 * 1024, 320: 80 * 1024 });
const empty = Object.freeze(Object.create(null));
const validId = (id) => typeof id === "string" && /^[A-Za-z0-9_-]{1,200}$/.test(id);
const validWidth = (width) => width === 160 || width === 320;
const validMime = /^(?:application\/(?:pdf|msword|vnd\.ms-(?:excel|powerpoint)|vnd\.openxmlformats-officedocument\.(?:wordprocessingml\.document|presentationml\.presentation|spreadsheetml\.sheet))|image\/(?:jpeg|png|webp))$/;

function versionISO(value) {
  if (!(value instanceof Date) && (typeof value !== "string" || !/^\d{4}-\d\d-\d\dT/.test(value))) return null;
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : null;
}

// Explicit operator clearance, never inferred from a visible card or otherwise
// obtained from Drive. The private config contains only public-safe receipts.
function parsePublicThumbnailManifest(raw) {
  if (typeof raw !== "string" || !raw || raw.length > 32768) return empty;
  try {
    const entries = JSON.parse(raw);
    if (!Array.isArray(entries) || entries.length > MAX_ENTRIES) return empty;
    const manifest = Object.create(null);
    for (const item of entries) {
      if (!item || !validId(item.nodeId) || Object.hasOwn(manifest, item.nodeId) ||
          !validId(item.parentId) || item.approval !== "explicit-public-first-page" ||
          !validMime.test(item.mimeType || "") ||
          !Number.isSafeInteger(item.sizeBytes) || item.sizeBytes <= 0 ||
          !item.modifiedTime || versionISO(item.modifiedTime) !== item.modifiedTime) return empty;
      const assets = Object.create(null);
      for (const width of [160, 320]) {
        const asset = item.assets?.[width];
        if (!asset || !Number.isSafeInteger(asset.sizeBytes) || asset.sizeBytes <= 0 ||
            asset.sizeBytes > MAX_DERIVATIVE_BYTES[width] || !/^v[1-9][0-9]{0,15}$/.test(asset.version || "") ||
            !/^[a-f0-9]{64}$/.test(asset.sha256 || "")) return empty;
        assets[width] = Object.freeze({ version: asset.version, sha256: asset.sha256 });
      }
      manifest[item.nodeId] = Object.freeze({
        parentId: item.parentId, mimeType: item.mimeType, sizeBytes: item.sizeBytes,
        modifiedTime: item.modifiedTime, assets: Object.freeze(assets),
      });
    }
    return Object.freeze(manifest);
  } catch {
    return empty;
  }
}

function createPublicThumbnailDelivery({ enabled, cloudName, manifestJson } = {}) {
  const manifest = enabled === "true" && /^[a-z0-9_-]{1,50}$/.test(cloudName || "")
    ? parsePublicThumbnailManifest(manifestJson) : empty;
  const resolve = function publicThumbnailUrl(node, width = 320) {
    if (!node || node.kind !== "file" || !validWidth(width)) return null;
    const id = node.nodeId || node.drive_id;
    if (!validId(id) || !Object.hasOwn(manifest, id) || isHeld(id) ||
        node.held === true || node.protected === true || isProtectedNode(node)) return null;
    const receipt = manifest[id];
    if ((node.parentNodeId || node.parent_drive_id) !== receipt.parentId ||
        (node.mimeType || node.mime_type) !== receipt.mimeType ||
        Number(node.sizeBytes ?? node.size_bytes) !== receipt.sizeBytes ||
        versionISO(node.modifiedTime || node.modified_time) !== receipt.modifiedTime) return null;
    const { version, sha256 } = receipt.assets[width];
    return CLOUDINARY_ORIGIN + "/" + cloudName + "/image/upload/" +
      version + "/" + NAMESPACE + "/" + sha256 + "-" + width + ".webp";
  };
  Object.defineProperty(resolve, "active", { value: Object.keys(manifest).length > 0 });
  return resolve;
}

const publicThumbnailUrl = createPublicThumbnailDelivery({
  enabled: process.env.PUBLIC_THUMBNAIL_CDN_ENABLED,
  cloudName: process.env.PUBLIC_THUMBNAIL_CLOUD_NAME,
  manifestJson: process.env.PUBLIC_THUMBNAIL_ASSET_MANIFEST,
});

module.exports = { CLOUDINARY_ORIGIN, createPublicThumbnailDelivery, publicThumbnailUrl };
