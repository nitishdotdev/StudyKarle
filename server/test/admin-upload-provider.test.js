const assert = require("node:assert/strict");
const test = require("node:test");
const { randomUUID } = require("node:crypto");
const provider = require("../src/services/adminUploadProvider");
const operation = randomUUID(), root = "synthetic-private-root", size = 128;
const sha = "a".repeat(64);
const properties = provider.markerProperties(operation, root);
const item = { id: "synthetic-new-object", size: String(size), mimeType: "application/pdf",
  parents: [root], appProperties: properties, trashed: false, ownedByMe: true, sha256Checksum: sha };

test("marked provider query is scoped to one root and bounded to two results", () => {
  const query = provider.markedUploadQuery(operation, root);
  assert.equal(query.pageSize, 2);
  assert.ok(query.q.includes(root));
  assert.ok(query.q.includes(operation));
  assert.throws(() => provider.markedUploadQuery("not-an-operation-id", root), TypeError);
});
test("only an exact owned and content-matched provider object is available for reconciliation", () => {
  assert.deepEqual(provider.selectMarkedUpload({ files: [item] }, operation, root, size, sha),
    { driveFileId: item.id, sizeBytes: size });
  for (const data of [
    { files: [] }, { files: [item, item] }, { files: [item], nextPageToken: "next" },
    { files: [{ ...item, ownedByMe: false }] }, { files: [{ ...item, parents: ["different-root"] }] },
    { files: [{ ...item, size: "1" }] }, { files: [{ ...item, sha256Checksum: undefined }] },
    { files: [{ ...item, appProperties: {} }] }, { files: [{ ...item, trashed: true }] },
  ]) assert.equal(provider.selectMarkedUpload(data, operation, root, size, sha), null);
});
