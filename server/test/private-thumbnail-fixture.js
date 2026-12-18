// Two generated flat-color WebP fixtures; no academic source content.
const bytes = { 160: Buffer.from("UklGRiQAAABXRUJQVlA4TBcAAAAvn8APAAdQyMJ0rf9hABLC//1SRP9TfwA=", "base64"), 320: Buffer.from("UklGRigAAABXRUJQVlA4TBsAAAAvP8EfAAdQlRrWqv8BBWkbMPVvvzsR/U/uv/8A", "base64") };
const { createHash } = require("node:crypto");
const fixture = (sourceId, parentId, modifiedTime) => ({
  sourceId, parentId, modifiedTime, driveVersion: "7",
  assets: Object.fromEntries([160, 320].map(width => [width, {
    driveId: "test_derivative_" + width, sizeBytes: bytes[width].length,
    sha256: createHash("sha256").update(bytes[width]).digest("hex"),
  }])),
});
const root = "test_my_drive_root";
const folder = "test_private_thumb_folder";
function provider(receipt, mode = "ok") {
  const base = { trashed: false, shared: false };
  const reads = [];
  return {
    reads,
    getDriveClient() {
      return {
        files: { async get({ fileId }) {
          if (mode === "unavailable") throw new Error("Provider unavailable");
          if (fileId === "root") return { data: { id: root } };
          if (fileId === folder) return { data: {
            ...base, id: folder, mimeType: "application/vnd.google-apps.folder",
            parents: [mode === "nested" ? receipt.parentId : root],
          } };
          if (fileId === receipt.sourceId) return { data: {
            id: fileId, trashed: false, parents: [receipt.parentId], mimeType: "application/pdf",
            modifiedTime: receipt.modifiedTime, version: mode === "stale" ? "8" : receipt.driveVersion,
          } };
          const variant = Object.values(receipt.assets).find(item => item.driveId === fileId);
          return { data: variant && { ...base, id: fileId, parents: [folder],
            mimeType: "image/webp", size: String(variant.sizeBytes),
            shared: mode === "shared", driveId: mode === "shared-drive" ? "shared-drive" : undefined,
          } };
        } },
        permissions: { async list({ fileId }) {
          return { data: {
            nextPageToken: mode === "paginated" ? "continue" : undefined,
            permissions: [{type: "user", role: "owner"}, ...(fileId !== folder && mode === "public"
              ? [{ type: "anyone", role: "reader" }] : [])],
          } };
        } },
      };
    },
    async readBoundedPreview(id, cap) {
      reads.push([id, cap]);
      const output = bytes[id.endsWith("160") ? 160 : 320];
      if (mode === "wrong-bytes") {
        const different = Buffer.from(output);
        different[different.length - 1] ^= 1;
        return different;
      }
      return output;
    },
  };
}
module.exports = { fixture, folder, bytes, provider };
