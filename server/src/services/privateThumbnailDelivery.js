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

function isStaticWebp(bytes, width) {
  if (bytes.length < 30 || bytes.toString("ascii", 0, 4) !== "RIFF" ||
      bytes.toString("ascii", 8, 12) !== "WEBP" || bytes.readUInt32LE(4) !== bytes.length - 8) return false;
  let canvas, frame;
  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const tag = bytes.toString("ascii", offset, offset + 4);
    const size = bytes.readUInt32LE(offset + 4);
    const data = offset + 8;
    const end = data + size + (size % 2);
    if (end > bytes.length) return false;
    // Only a single still frame; strip ICC, EXIF, XMP and any unknown chunks.
    if (tag === "VP8X" && offset === 12 && size === 10 && (bytes[data] & ~0x10) === 0) {
      canvas = [bytes.readUIntLE(data + 4, 3) + 1, bytes.readUIntLE(data + 7, 3) + 1];
    } else if (tag === "ALPH" && canvas && !frame) {
      // Optional alpha plane; frame dimensions must still equal the canvas.
    } else if (tag === "VP8L" && !frame && size >= 5 && bytes[data] === 0x2f) {
      const dim = bytes.readUInt32LE(data + 1);
      frame = [(dim & 0x3fff) + 1, ((dim >>> 14) & 0x3fff) + 1];
    } else if (tag === "VP8 " && !frame && size >= 10 && bytes.toString("hex", data + 3, data + 6) === "9d012a") {
      frame = [bytes.readUInt16LE(data + 6) & 0x3fff, bytes.readUInt16LE(data + 8) & 0x3fff];
    } else {
      return false;
    }
    offset = end;
  }
  return offset === bytes.length && frame?.[0] === width && frame[1] > 0 &&
    frame[1] <= 1280 && (!canvas || (canvas[0] === frame[0] && canvas[1] === frame[1]));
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

  async function read(receipt, warmBytes) {
    // Limit the whole operation, not the main document preview pool. No cached
    // Drive permission, location or current-source decision survives a request.
    if (active >= 2) return null;
    active++;
    const signal = AbortSignal.timeout(deps.timeoutMs ?? 5000);
    const request = { timeout: 1500, retry: false, signal };
    let finish;
    const timeout = new Promise(resolve => {
      finish = () => resolve(null);
      signal.addEventListener("abort", finish, { once: true });
    });
    const work = verifyAndRead(receipt, warmBytes, request).catch(() => null).finally(() => {
      active--;
      signal.removeEventListener("abort", finish);
    });
    // Even if authentication or a metadata client ignores cancellation, the
    // response deadline still applies; do not free that slot until it settles.
    return Promise.race([work, timeout]);
  }

  async function verifyAndRead(receipt, warmBytes, request) {
    const service = deps.service || require("./driveService");
    const drive = service.getDriveClient();
    const { signal } = request;
    const get = async (fileId, fields) => {
      signal.throwIfAborted();
      return (await drive.files.get({ fileId, fields }, request)).data;
    };
    async function ownerOnly(fileId) {
      signal.throwIfAborted();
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
    const file = await get(receipt.driveId, base + ",size,sha256Checksum");
    if (!isPrivate(file, receipt.driveId) || file.mimeType !== "image/webp" ||
        file.parents?.length !== 1 || file.parents[0] !== folder || file.size !== String(receipt.sizeBytes) ||
        file.sha256Checksum !== receipt.sha256 ||
        !await ownerOnly(receipt.driveId)) return null;

    // Confirm the enrolled source revision in Drive even on warm-byte hits.
    const source = await get(receipt.sourceId, "id,mimeType,parents,trashed,modifiedTime,version");
    if (source?.id !== receipt.sourceId || source.trashed !== false || source.mimeType !== "application/pdf" ||
        source.parents?.length !== 1 || source.parents[0] !== receipt.parentId ||
        revision(source.modifiedTime) !== receipt.modifiedTime || source.version !== receipt.driveVersion) return null;
    signal.throwIfAborted();
    const bytes = warmBytes ?? await readThumbnailBytes(drive, receipt, request);
    signal.throwIfAborted();
    if (!Buffer.isBuffer(bytes) || bytes.length !== receipt.sizeBytes ||
        !isStaticWebp(bytes, receipt.width) ||
        createHash("sha256").update(bytes).digest("hex") !== receipt.sha256) return null;
    return { mimeType: "image/webp", bytes, versioned: true };
  }

  return { match, read };
}

// Separate from driveService.readBoundedPreview: thumbnail work cannot occupy
// the application's two document-preview slots.
async function readThumbnailBytes(drive, receipt, request) {
  const { signal } = request;
  const response = await drive.files.get({ fileId: receipt.driveId, alt: "media" }, {
    ...request, responseType: "stream",
  });
  const stream = response.data;
  const cancel = () => stream.destroy();
  if (signal.aborted) {
    cancel();
    signal.throwIfAborted();
  }
  signal.addEventListener("abort", cancel, { once: true });
  const parts = [];
  let total = 0;
  try {
    for await (const chunk of stream) {
      signal.throwIfAborted();
      total += chunk.length;
      if (total > receipt.sizeBytes) return null;
      parts.push(chunk);
    }
    return Buffer.concat(parts, total);
  } finally {
    signal.removeEventListener("abort", cancel);
    stream.destroy();
  }
}

module.exports = { createPrivateThumbnailDelivery };
