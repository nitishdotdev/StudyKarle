const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const view = require("../src/services/applicationResourceView");

const ROOT = "synthetic-storage-folder";
const FILE = "synthetic-storage-file";
const rootId = randomUUID();
const fileId = randomUUID();
const model = { async publicIds(ids) {
  return new Map(ids.flatMap(id => id === ROOT ? [[id, rootId]] : id === FILE ? [[id, fileId]] : []));
}};
const node = { nodeId: FILE, parentNodeId: ROOT, name: "Physics.pdf", kind: "file", drive_id: FILE, path: "Physics/Physics.pdf", canPreview: true };
const root = { nodeId: ROOT, name: "Physics", kind: "folder" };
function noStorage(result) {
  const json = JSON.stringify(result);
  assert.ok(!json.includes(ROOT));
  assert.ok(!json.includes(FILE));
}
test("mapped listing and breadcrumbs preserve ordinary view metadata", async () => {
  const result = await view.listing({ node: root, parent: null, files: [node], folders: [], ancestors: [] }, model);
  assert.equal(result.node.nodeId, rootId);
  assert.equal(result.files[0].nodeId, fileId);
  assert.equal(result.files[0].parentNodeId, rootId);
  assert.equal(result.files[0].canPreview, true);
  noStorage(result);
});
test("saved, search and activity output use opaque resource identifiers", async () => {
  const result = await view.savedFiles([{ driveId: FILE, name: "Physics.pdf", canPreview: true }], model);
  assert.equal(result[0].driveId, fileId);
  noStorage(result);
  const hits = await view.searchHits([{ source: "drive", nodeId: FILE, kind: "file", ancestors: [root], drive_file_id: FILE, title: "Physics" },
    { source: "note", id: 12, kind: "file", driveFileId: FILE, title: "Legacy" }], model);
  assert.equal(hits[0].href, "/drive/file/" + fileId);
  assert.equal(hits[0].ancestors[0].nodeId, rootId);
  assert.equal(hits[1].href, "/notes/12");
  noStorage(hits);
  const history = await view.activity([{ resourceType: "drive", pdfId: FILE, pdfExists: true }, { resourceType: "note", pdfId: "12", pdfExists: true }, { resourceType: "drive", pdfId: "missing", pdfName: "Old", pdfExists: true }], model);
  assert.equal(history[0].pdfId, fileId);
  assert.equal(history[1].pdfId, "12");
  assert.equal(history[2].pdfId, null);
  assert.equal(history[2].pdfExists, false);
  noStorage(history);
});
test("missing identity fails closed instead of serializing the storage value", async () => {
  await assert.rejects(view.listing({ node: { ...node, nodeId: "missing" }, ancestors: [] }, model), error => error.statusCode === 503 && !error.message.includes("missing"));
  await assert.rejects(view.savedFiles([{ driveId: "missing" }], model), error => error.statusCode === 503);
});
