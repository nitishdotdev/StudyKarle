const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createPrivateThumbnailDelivery } = require("../src/services/privateThumbnailDelivery");
const { fixture, folder, bytes, provider } = require("./private-thumbnail-fixture");
const receipt = fixture("test_pdf_node", "test_pdf_parent", "2026-12-16T12:00:00.000Z");
const node = { drive_id: receipt.sourceId, parent_drive_id: receipt.parentId,
  modified_time: new Date(receipt.modifiedTime), mime_type: "application/pdf", kind: "file" };
const env = {
  PRIVATE_THUMBNAIL_DRIVE_ENABLED: "true",
  PRIVATE_THUMBNAIL_DRIVE_FOLDER_ID: folder,
  PRIVATE_THUMBNAIL_ASSET_MANIFEST: JSON.stringify([receipt]),
  GOOGLE_DRIVE_FOLDER_ID: "test_library_folder",
};

test("enrolled private variants are versioned, bounded and integrity checked", async () => {
  const service = provider(receipt);
  const delivery = createPrivateThumbnailDelivery(env, { service });
  for (const width of [160, 320]) {
    assert.deepEqual(await delivery.read(delivery.match(node, width)),
      { mimeType: "image/webp", bytes: bytes[width], versioned: true });
  }
  assert.deepEqual(service.reads, [160, 320].map(width => [receipt.assets[width].driveId, bytes[width].length]));
  assert.equal(delivery.match({ ...node, modified_time: "2026-12-17" }, 320), null);
  assert.equal(delivery.match({ ...node, parent_drive_id: "test_moved_parent" }, 320), null);
  assert.equal(delivery.match({ ...node, mime_type: "image/png" }, 320), null);
  assert.equal(delivery.match(node, 640), null);
});

test("disabled, malformed and overlapping configurations cannot enroll a document", () => {
  for (const overrides of [
    { PRIVATE_THUMBNAIL_DRIVE_ENABLED: "false" },
    { PRIVATE_THUMBNAIL_ASSET_MANIFEST: "not json" },
    { PRIVATE_THUMBNAIL_ASSET_MANIFEST: JSON.stringify([receipt, receipt]) },
    { GOOGLE_DRIVE_FOLDER_ID: folder },
    { GOOGLE_COMMUNITY_REVIEW_FOLDER_ID: folder },
  ]) assert.equal(createPrivateThumbnailDelivery({ ...env, ...overrides }).match(node, 320), null);
});

test("Drive ACL, location, freshness, provider failure and corrupt bytes fall back", async () => {
  for (const mode of ["nested", "shared", "shared-drive", "public", "paginated", "stale", "unavailable", "wrong-bytes"]) {
    const service = provider(receipt, mode);
    const delivery = createPrivateThumbnailDelivery(env, { service });
    assert.equal(await delivery.read(delivery.match(node, 320)), null, mode);
    assert.equal(service.reads.length, mode === "wrong-bytes" ? 1 : 0, mode);
  }
});
