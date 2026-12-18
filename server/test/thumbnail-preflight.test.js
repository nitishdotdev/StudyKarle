const { createHash } = require("node:crypto");
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createThumbnailPreflight } = require("../src/services/thumbnailPreflight");
const who = "test-owner";
const IDs = { sourceId: "fixture-source", parentId: "fixture-parent", folderId: "fixture-folder" };
const deadline = new Date(600000).toISOString();
function fixture(fault) {
  const owner = { id: who, type: "user", role: "owner" };
  const calls = [];
  const wrap = (params, options, data) => {
    calls.push(params);
    assert.equal(params.alt, undefined);
    assert.equal(options.retry, false);
    assert.ok(options.signal instanceof AbortSignal);
    return { data };
  };
  const drive = {
    about: { get: (p, o) => wrap(p, o, { user: { permissionId: fault === "identity" ? "wrong" : who },
      storageQuota: { limit: fault === "capacity" ? "10" : "500000", usage: "100" } }) },
    files: { get: (p, o) => wrap(p, o, p.fileId === "root" ? { id: "fixture-root" } :
      p.fileId === IDs.sourceId ? { mimeType: "application/pdf", parents: [IDs.parentId], trashed: false, version: "12",
        modifiedTime: fault === "timestamp" ? null : "2026-12-18T00:00:00.000Z", capabilities: { canDownload: true } } :
        { mimeType: "application/vnd.google-apps.folder", parents: ["fixture-root"], trashed: false, capabilities: { canAddChildren: true } }) },
    permissions: { list: (p, o) => wrap(p, o, { permissions: [owner].concat(
      fault === "sharing" && p.fileId === IDs.folderId ? [{ type: "anyone", role: "reader" }] : []),
      nextPageToken: fault === "pagination" ? "unknown" : undefined }) },
  };
  const env = { NODE_ENV: "production", GOOGLE_DRIVE_FOLDER_ID: fault === "same" ? IDs.folderId : "fixture-library",
    PRIVATE_THUMBNAIL_PREFLIGHT: fault === "off" ? "" : JSON.stringify({ ...IDs,
      ownerDigest: createHash("sha256").update(who).digest("hex"), until: fault === "expired" ? new Date(0).toISOString() : deadline }) };
  return { run: createThumbnailPreflight({ env, now: () => 0, getDriveClient: () => drive }), calls };
}

test("reads exact metadata without media and only once", async () => {
  const { run, calls } = fixture();
  assert.deepEqual(await run(), { status: "verified", version: "12", modifiedTime: "2026-12-18T00:00:00.000Z" });
  assert.equal(await run(), null);
  assert.equal(calls.length, 6);
});
for (const [fault, expected, count] of [
  ["off", null, 0], ["same", null, 0], ["expired", null, 0],
  ["identity", "identity-not-verified", 1], ["sharing", "destination-not-verified", 6],
  ["timestamp", "source-not-verified", 6], ["pagination", "source-not-verified", 6],
  ["capacity", "capacity-not-verified", 6],
]) test("fails closed: " + fault, async () => {
  const { run, calls } = fixture(fault);
  assert.equal((await run())?.status ?? null, expected);
  assert.equal(calls.length, count);
});