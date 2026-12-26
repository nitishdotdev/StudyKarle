const { test } = require("node:test");
const assert = require("node:assert/strict");
const { catalogIds, catalogView, metadataIds, metadataView, projectPath } = require("../src/services/publicCatalogView");
const raw = "synthetic-storage-resource";
const parent = "synthetic-storage-parent";
const uuid = "00000000-0000-4000-8000-000000000001";
const parentUuid = "00000000-0000-4000-8000-000000000002";
const ids = new Map([[raw, uuid], [parent, parentUuid]]);
const path = "/resource/" + raw + "/notes";
const ancestorPath = "/explore/f/" + parent + "/year-1";

test("catalog and resource metadata project opaque application identity without retaining internal values", () => {
  const data = { node: { nodeId: raw, name: "Notes", kind: "file", slug: "notes", storageId: raw },
    parent: { nodeId: parent, name: "Year 1", kind: "folder", slug: "year-1" },
    ancestors: [{ nodeId: parent, name: "Year 1", slug: "year-1" }] };
  const meta = { path, title: "Notes", description: "Academic resource", breadcrumbItems: [
    { name: "Year", path: ancestorPath }, { name: "Notes", path }],
    extraGraph: [{ "@type": "LearningResource", url: path, name: "Notes", description: "Summary" }],
    folderLabels: { [parent]: "Year 1" },
    studySections: [{ heading: "Related", text: "Learn", links: [{ path: ancestorPath, label: "Year 1" }] }] };
  assert.deepEqual(new Set(catalogIds(data)), new Set([raw, parent]));
  assert.deepEqual(new Set(metadataIds(meta)), new Set([raw, parent]));
  const view = { ...catalogView(data, ids), seo: metadataView(meta, ids) };
  const json = JSON.stringify(view);
  assert.equal(view.node.nodeId, uuid);
  assert.equal(view.parent.nodeId, parentUuid);
  assert.equal(view.seo.path, "/resource/" + uuid + "/notes");
  assert.equal(view.seo.folderLabels[parentUuid], "Year 1");
  assert.equal(view.seo.studySections[0].links[0].path, "/explore/f/" + parentUuid + "/year-1");
  assert.ok(!json.includes(raw) && !json.includes(parent));
});
test("missing mapping fails closed; ordinary static links unchanged", () => {
  assert.throws(() => projectPath(path, new Map()), /Resource identity is not available/);
  assert.equal(projectPath("/explore", ids), "/explore");
});
