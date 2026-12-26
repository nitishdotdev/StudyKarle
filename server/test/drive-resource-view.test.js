const assert = require("node:assert/strict");
const test = require("node:test");
const { resourceView, breadcrumbView } = require("../src/services/driveResourceView");

const file = {
  drive_id: "fixture-private-file", parent_drive_id: "fixture-private-parent",
  name: "Fixture.pdf", kind: "file", mime_type: "application/pdf",
  size_bytes: "42", depth: 1, internalMetadata: "not-for-view",
};
const identities = new Map([
  [file.drive_id, "9c390345-9f76-4a19-a054-3d5fbb54f182"],
  [file.parent_drive_id, "b6508bb6-9794-4c73-b579-1043d83d31b0"],
]);

test("explicit resource and breadcrumb views include only application references", () => {
  const view = resourceView(file, identities);
  assert.equal(view.nodeId, identities.get(file.drive_id));
  assert.equal(view.parentNodeId, identities.get(file.parent_drive_id));
  assert.equal(view.sizeBytes, 42);
  assert.deepEqual(breadcrumbView([{ nodeId: file.parent_drive_id, name: "Folder", extra: "unused" }], identities),
    [{ nodeId: identities.get(file.parent_drive_id), name: "Folder" }]);
  const serialized = JSON.stringify(view);
  assert.equal(serialized.includes(file.drive_id), false);
  assert.equal(serialized.includes(file.parent_drive_id), false);
  assert.equal(view.internalMetadata, undefined);
});
test("incomplete mapping cannot silently produce a raw resource reference", () => {
  assert.throws(() => resourceView(file, new Map()), { statusCode: 503 });
  assert.throws(() => resourceView(file, new Map([[file.drive_id, identities.get(file.drive_id)]])), { statusCode: 503 });
});
