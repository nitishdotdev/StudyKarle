const { readFileSync } = require("node:fs");
const path = require("node:path");
const { runInNewContext } = require("node:vm");
const test = require("node:test");
const assert = require("node:assert/strict");

function setup({ failWrites = false } = {}) {
  const calls = { reads: 0, writes: 0, drive: 0, holds: 0 };
  const bytes = Buffer.from("fixture");
  const module = { exports: {} };
  runInNewContext(readFileSync(path.resolve(__dirname, "../src/services/thumbnailService.js"), "utf8"), {
    Buffer, Date, setTimeout, clearTimeout, module,
    require(id) {
      switch (id) {
        case "./academicReviewHold": return { assertReadable() { calls.holds += 1; } };
        case "../models/driveThumbnailModel": return {
          async findByDriveId() { calls.reads += 1; return null; },
          async upsert() { calls.writes += 1; if (failWrites) throw Error("fixture failure"); },
        };
        case "./driveService": return {
          async getThumbnail() { calls.drive += 1; return { buffer: bytes, mimeType: "image/webp" }; },
        };
        case "../utils/logger": return { error() {} };
        case "./privateThumbnailDelivery": return { createPrivateThumbnailDelivery() { return { match: () => null }; } };
        default: throw Error("Unexpected module: " + id);
      }
    },
  });
  return { getThumbnail: module.exports.getThumbnail, calls };
}
const node = { drive_id: "fixture", modified_time: "2026-12-01T00:00:00Z" };

test("freshly stored version fills hot cache without a second Neon binary read", async () => {
  const { getThumbnail, calls } = setup();
  const first = await getThumbnail(node);
  const second = await getThumbnail(node);
  assert.equal(first, second);
  assert.deepEqual(calls, { reads: 1, writes: 1, drive: 1, holds: 2 });
  await getThumbnail({ ...node, modified_time: "2026-12-02T00:00:00Z" });
  assert.deepEqual(calls, { reads: 2, writes: 2, drive: 2, holds: 3 });
});

test("failed persistence does not seed the hot cache", async () => {
  const { getThumbnail, calls } = setup({ failWrites: true });
  await getThumbnail(node);
  await getThumbnail(node);
  assert.deepEqual(calls, { reads: 2, writes: 2, drive: 2, holds: 2 });
});

test("unversioned results do not seed the hot cache", async () => {
  const { getThumbnail, calls } = setup();
  await getThumbnail({ ...node, modified_time: null });
  await getThumbnail({ ...node, modified_time: null });
  assert.deepEqual(calls, { reads: 2, writes: 2, drive: 2, holds: 2 });
});
