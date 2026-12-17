"use strict";
const assert = require("node:assert/strict");
const test = require("node:test");
const { createPublicMetadataCache } = require("../src/services/publicMetadataCache");
const { createPublicThumbnailDelivery, publicThumbnailUrl } = require("../src/services/publicThumbnailDelivery");

test("coalesces same catalog operation; retains successful results only until TTL", async () => {
  let now = 0;
  let calls = 0;
  const cache = createPublicMetadataCache({ now: () => now, ttl: 5 });
  const load = async () => ({ version: ++calls });
  const values = await Promise.all(Array.from({ length: 30 }, () => cache("folder:fixture", load)));
  assert.equal(calls, 1);
  assert.ok(values.every(value => value.version === 1));
  now = 6;
  assert.equal((await cache("folder:fixture", load)).version, 2);
  await assert.rejects(cache("missing", async () => { throw Error("missing"); }), /missing/);
  assert.equal((await cache("missing", load)).version, 3);
  // A successful file lookup may share an in-flight read, never a stale permission result.
  await Promise.all([cache("file:fixture", load, false), cache("file:fixture", load, false)]);
  assert.equal(calls, 4);
  assert.equal((await cache("file:fixture", load, false)).version, 5);
});

test("metadata cache applies both entry and byte bounds", async () => {
  let calls = 0;
  const load = () => ({ v: ++calls });
  const cache = createPublicMetadataCache({ maxEntries: 1, maxBytes: 12 });
  await cache("a", load);
  await cache("b", load);
  assert.equal((await cache("a", load)).v, 3);
  const oversized = () => ({ v: String(++calls).repeat(100) });
  assert.notDeepEqual(await cache("a:large", oversized), await cache("a:large", oversized));
});

const time = "2026-12-16T12:00:00.000Z";
const id = "fixture-public-doc";
const file = {
  nodeId: id, parentNodeId: "fixture-public-folder", kind: "file",
  mimeType: "application/pdf", sizeBytes: 1234, modifiedTime: new Date(time),
  path: "Library/Public handouts/Synthetic practice example.pdf",
};
const receipt = {
  nodeId: id, parentId: file.parentNodeId, mimeType: file.mimeType,
  sizeBytes: file.sizeBytes, modifiedTime: time, approval: "explicit-public-first-page",
  assets: { 160: { version: "v123", sizeBytes: 32000, sha256: "a".repeat(64) }, 320: { version: "v124", sizeBytes: 80000, sha256: "b".repeat(64) } },
};
const config = { enabled: "true", cloudName: "fixture", manifestJson: JSON.stringify([receipt]) };

test("actual CDN delivery is disabled unless switched on with complete valid receipts", () => {
  assert.equal(publicThumbnailUrl(file), null);
  for (const change of [
    { enabled: "false" }, { manifestJson: "" }, { cloudName: "bad/../host" },
    { manifestJson: "[" }, { manifestJson: "[]".repeat(20000) },
    { manifestJson: JSON.stringify([receipt, receipt]) },
    { manifestJson: JSON.stringify([{ ...receipt, approval: "visible-in-catalog" }]) },
    { manifestJson: JSON.stringify([{ ...receipt, assets: { 160: receipt.assets[160] } }]) },
    { manifestJson: JSON.stringify([{ ...receipt, assets: { ...receipt.assets, 160: { ...receipt.assets[160], sizeBytes: 32769 } } }]) },
    { manifestJson: JSON.stringify([{ ...receipt, assets: { ...receipt.assets, 320: { ...receipt.assets[320], sizeBytes: 81921 } } }]) },
    { manifestJson: JSON.stringify([{ ...receipt, assets: { ...receipt.assets, 320: { ...receipt.assets[320], sizeBytes: 0 } } }]) },
  ]) {
    const resolve = createPublicThumbnailDelivery({ ...config, ...change });
    assert.equal(resolve.active, false);
    assert.equal(resolve(file), null);
  }
});

test("two pre-generated exact WebPs produce only opaque immutable public URLs", () => {
  const resolve = createPublicThumbnailDelivery(config);
  assert.equal(resolve.active, true);
  assert.equal(resolve(file, 160),
    "https://res.cloudinary.com/fixture/image/upload/v123/studykarle/public-thumbnails/" + "a".repeat(64) + "-160.webp");
  assert.equal(resolve(file),
    "https://res.cloudinary.com/fixture/image/upload/v124/studykarle/public-thumbnails/" + "b".repeat(64) + "-320.webp");
  const bad = { ...receipt, assets: { ...receipt.assets, 320: { version: "v125", sha256: "https://drive.google.com" } } };
  assert.equal(createPublicThumbnailDelivery({ ...config, manifestJson: JSON.stringify([bad]) })(file), null);
  for (const width of ["160", null, 1, 640]) assert.equal(resolve(file, width), null);
});

test("a moved, changed, held, unknown, or gated source cannot yield a public URL", () => {
  const resolve = createPublicThumbnailDelivery(config);
  for (const change of [
    { nodeId: "other" }, { nodeId: "__proto__" }, { kind: "folder" },
    { parentNodeId: "moved" }, { sizeBytes: 1235 }, { modifiedTime: null },
    { modifiedTime: new Date("2026-12-16T12:00:01.000Z") }, { mimeType: "image/png" },
    { held: true }, { protected: true }, { ancestors: [{ name: "Year 1" }] },
    { path: "Library/Year 2/Unit 1/Practice.pdf" }, { ancestors: [{ name: "Year 3" }] },
    { path: "Library/4th year/Practice.pdf" },
  ]) assert.equal(resolve({ ...file, ...change }), null);
});

test("configured academic review hold overrides a complete manifest receipt", () => {
  const { spawnSync } = require("node:child_process");
  const modulePath = require.resolve("../src/services/publicThumbnailDelivery");
  const code = [
    "const { createPublicThumbnailDelivery } = require(" + JSON.stringify(modulePath) + ");",
    "const resolve = createPublicThumbnailDelivery(" + JSON.stringify(config) + ");",
    "if (!resolve.active || resolve(" + JSON.stringify(file) + ") !== null) process.exitCode = 1;",
  ].join("\n");
  const child = spawnSync(process.execPath, ["-e", code], {
    env: { ...process.env, ACADEMIC_REVIEW_HOLD_IDS: id }, timeout: 3000,
  });
  assert.equal(child.status, 0, child.stderr?.toString());
});
