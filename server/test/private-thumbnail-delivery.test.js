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
  assert.deepEqual(service.reads, [160, 320].map(width => receipt.assets[width].driveId));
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
  for (const mode of ["nested", "shared", "shared-drive", "public", "changed-same-size", "paginated", "stale", "unavailable", "wrong-bytes", "oversize"]) {
    const service = provider(receipt, mode);
    const delivery = createPrivateThumbnailDelivery(env, { service });
    assert.equal(await delivery.read(delivery.match(node, 320)), null, mode);
    assert.equal(service.reads.length, ["wrong-bytes", "oversize"].includes(mode) ? 1 : 0, mode);
  }
});

test("an entire hung verification falls back within the shared operation deadline", async () => {
  const keepLoop = setInterval(() => {}, 100);
  try {
    const delivery = createPrivateThumbnailDelivery(env, { service: provider(receipt, "hang"), timeoutMs: 25 });
    assert.equal(await delivery.read(delivery.match(node, 320)), null);
  } finally {
    clearInterval(keepLoop);
  }
});

test("cached bytes never bypass fresh ACL or source-version checks", async () => {
  const service = provider(receipt);
  const delivery = createPrivateThumbnailDelivery(env, { service });
  const match = delivery.match(node, 320);
  assert.deepEqual(await delivery.read(match, bytes[320]), { mimeType: "image/webp", bytes: bytes[320], versioned: true });
  for (const mode of ["nested", "shared", "public", "stale", "changed-same-size"]) {
    service.setMode(mode);
    assert.equal(await delivery.read(match, bytes[320]), null, mode);
  }
  assert.deepEqual(service.reads, []);
});

test("the configured integrity hash does not authorize an oversized WebP canvas", async () => {
  const fake = Buffer.from(bytes[160]);
  const { createHash } = require("node:crypto");
  assert.equal(fake.toString("ascii", 12, 16), "VP8L");
  const dim = fake.readUInt32LE(21);
  fake.writeUInt32LE(((dim & 0xf0003fff) | (2000 << 14)) >>> 0, 21);
  const taller = { ...receipt, assets: { ...receipt.assets, 160: {
    ...receipt.assets[160], sha256: createHash("sha256").update(fake).digest("hex"),
  } } };
  const delivery = createPrivateThumbnailDelivery({ ...env, PRIVATE_THUMBNAIL_ASSET_MANIFEST: JSON.stringify([taller]) },
    { service: provider(taller) });
  assert.equal(await delivery.read(delivery.match(node, 160), fake), null);
});
