"use strict";

const { createHash } = require("node:crypto");
const { isHeld } = require("./academicReviewHold");
const FOLDER = "application/vnd.google-apps.folder";
const WIDTH_LIMIT = Object.freeze({ 160: 32 * 1024, 320: 80 * 1024 });
const id = (value) => typeof value === "string" && /^[a-zA-Z0-9_-]{10,128}$/.test(value);
const revision = (value) => {
  const timestamp = value && new Date(value).getTime();
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null;
};
const isPrivate = (file, expectedId) =>
  file?.id === expectedId && file.trashed === false && file.shared === false && !file.driveId;

function webpWidth(bytes) {
  if (bytes.length < 30 || bytes.toString("ascii", 0, 4) !== "RIFF" ||
      bytes.toString("ascii", 8, 12) !== "WEBP" || bytes.readUInt32LE(4) !== bytes.length - 8) return null;
  const tag = bytes.toString("ascii", 12, 16);
  const size = bytes.readUInt32LE(16);
  if (size + 20 + (size % 2) > bytes.length) return null;
  if (tag === "VP8X" && size === 10) return bytes.readUIntLE(24, 3) + 1;
  if (tag === "VP8L" && size >= 5 && bytes[20] === 0x2f) return (bytes.readUInt32LE(21) & 0x3fff) + 1;
  if (tag === "VP8 " && size >= 10 && bytes.toString("hex", 23, 26) === "9d012a") {
    return bytes.readUInt16LE(26) & 0x3fff;
  }
  return null;
}

function loadManifest(raw) {
  const manifest = new Map();
  const used = new Set();
  try {
    if (typeof raw !== "string" || raw.length > 32_768) return new Map();
    const entries = JSON.parse(raw);
    if (!Array.isArray(entries) || entries.length > 20) return new Map();
    for (const entry of entries) {
      if (!id(entry?.sourceId) || used.has(entry.sourceId) || !id(entry.parentId) ||
          typeof entry.modifiedTime !== "string" || revision(entry.modifiedTime) !== entry.modifiedTime ||
          !/^[1-9][0-9]{0,29}$/.test(entry.driveVersion || "") ||
          entry.assets == null) return new Map();
      used.add(entry.sourceId);
      const assets = {};
      for (const width of [160, 320]) {
        const asset = entry.assets[width];
        if (!id(asset?.driveId) || used.has(asset.driveId) || !Number.isInteger(asset.sizeBytes) ||
            asset.sizeBytes < 30 || asset.sizeBytes > WIDTH_LIMIT[width] ||
            !/^[0-9a-f]{64}$/.test(asset.sha256 || "")) return new Map();
        used.add(asset.driveId);
        assets[width] = { driveId: asset.driveId, sizeBytes: asset.sizeBytes, sha256: asset.sha256 };
      }
      manifest.set(entry.sourceId, { parentId: entry.parentId, modifiedTime: entry.modifiedTime, driveVersion: entry.driveVersion, assets });
    }
  } catch {
    return new Map();
  }
  return manifest;
}

function createPrivateThumbnailDelivery(env = process.env, deps = {}) {
  const folder = env.PRIVATE_THUMBNAIL_DRIVE_FOLDER_ID;
  const library = env.GOOGLE_DRIVE_FOLDER_ID;
  const review = env.GOOGLE_COMMUNITY_REVIEW_FOLDER_ID;
  const manifest = env.PRIVATE_THUMBNAIL_DRIVE_ENABLED === "true" && id(folder) &&
    id(library) && folder !== library && folder !== review
    ? loadManifest(env.PRIVATE_THUMBNAIL_ASSET_MANIFEST) : new Map();
  let active = 0;

  function match(node, width) {
    if (!node || node.kind !== "file" || node.mime_type !== "application/pdf" || isHeld(node.drive_id) ||
        (width !== 160 && width !== 320)) return null;
    const entry = manifest.get(node.drive_id);
    const asset = entry?.assets[width];
    if (!asset || entry.parentId !== node.parent_drive_id || entry.modifiedTime !== revision(node.modified_time) ||
        [folder, library, review, entry.parentId].includes(asset.driveId) || isHeld(asset.driveId)) return null;
    return { sourceId: node.drive_id, parentId: entry.parentId, modifiedTime: entry.modifiedTime,
      driveVersion: entry.driveVersion, width, ...asset };
  }

  async function read(receipt) {
    if (active >= 2) return null;
    active++;
    try {
      const service = deps.service || require("./driveService");
      const drive = service.getDriveClient();
      const request = { timeout: 1500, retry: false, signal: AbortSignal.timeout(5000) };
      const get = async (fileId, fields) => (await drive.files.get({ fileId, fields }, request)).data;
      async function ownerOnly(fileId) {
        const { data } = await drive.permissions.list({
          fileId, pageSize: 100, fields: "nextPageToken,permissions(type,role,deleted)",
        }, request);
        const principals = data?.permissions?.filter(p => p?.deleted !== true);
        return !data?.nextPageToken && principals?.length === 1 &&
          principals[0]?.type === "user" && principals[0]?.role === "owner";
      }
      const root = await get("root", "id");
      if (!id(root?.id) || [receipt.sourceId, receipt.driveId, folder, library, review].includes(root.id)) return null;
      const base = "id,mimeType,parents,trashed,shared,driveId";
      const box = await get(folder, base);
      if (!isPrivate(box, folder) || box.mimeType !== FOLDER ||
          box.parents?.length !== 1 || box.parents[0] !== root.id || !await ownerOnly(folder)) return null;
      const file = await get(receipt.driveId, base + ",size");
      if (!isPrivate(file, receipt.driveId) || file.mimeType !== "image/webp" ||
          file.parents?.length !== 1 || file.parents[0] !== folder || file.size !== String(receipt.sizeBytes) ||
          !await ownerOnly(receipt.driveId)) return null;

      // Confirm the enrolled source version in Drive as well as in the local mirror.
      const source = await get(receipt.sourceId, "id,mimeType,parents,trashed,modifiedTime,version");
      if (source?.id !== receipt.sourceId || source.trashed !== false || source.mimeType !== "application/pdf" ||
          source.parents?.length !== 1 || source.parents[0] !== receipt.parentId ||
          revision(source.modifiedTime) !== receipt.modifiedTime || source.version !== receipt.driveVersion) return null;
      const bytes = await service.readBoundedPreview(receipt.driveId, receipt.sizeBytes);
      if (!Buffer.isBuffer(bytes) || bytes.length !== receipt.sizeBytes ||
          webpWidth(bytes) !== receipt.width ||
          createHash("sha256").update(bytes).digest("hex") !== receipt.sha256) return null;
      return { mimeType: "image/webp", bytes, versioned: true };
    } catch {
      return null;
    } finally {
      active--;
    }
  }

  return { match, read };
}

module.exports = { createPrivateThumbnailDelivery };
