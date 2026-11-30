const assert = require("node:assert/strict");
const { after, test } = require("node:test");
const { randomUUID } = require("node:crypto");

if (process.env.DATABASE_URL || !/^studykarle_course_test_[a-z0-9_]+$/i.test(process.env.DB_NAME || "")) {
  throw new Error("Run against a dedicated studykarle_course_test_ database");
}
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "community_retention_test_secret";
process.env.GOOGLE_DRIVE_FOLDER_ID = "retention-library-fixture";
process.env.GOOGLE_COMMUNITY_REVIEW_FOLDER_ID = "retention-quarantine-fixture";

const db = require("../src/config/db");
const rows = () => db("community_submissions");
const prefix = "retention-" + randomUUID();
const now = new Date("2030-03-01T00:00:00Z");
const expired = new Date("2030-02-28T23:59:59Z");
const future = new Date("2030-03-01T00:00:01Z");
const calls = [];
const fail = new Set();
let safeFolder = true;

require.cache[require.resolve("../src/services/driveService")] = {
  exports: {
    async assertPrivateReviewFolder(folder, library) {
      assert.equal(folder, "retention-quarantine-fixture");
      assert.equal(library, "retention-library-fixture");
      if (!safeFolder) throw new Error("Unsafe fixture quarantine");
    },
    async deleteQuarantinedFile(id, folder) {
      assert.equal(folder, "retention-quarantine-fixture");
      calls.push(id);
      if (fail.has(id)) throw new Error("Synthetic Drive failure");
    },
  },
};

const { cleanExpiredSubmissions } = require("../src/services/communityRetentionService");
const { update } = require("../src/services/communitySubmissionService");

async function submission(status, deleteAfter) {
  const [row] = await rows().insert({
    title: "Retention fixture",
    status,
    delete_after: deleteAfter,
    drive_file_id: prefix + "-" + randomUUID(),
    original_filename: "notes.pdf",
    mime_type: "application/pdf",
    size_bytes: 42,
  }).returning("*");
  return row;
}

const exists = (row) => rows().where({ id: row.id }).first();

after(async () => {
  try {
    await rows().whereLike("drive_file_id", prefix + "%").del();
  } finally {
    await db.destroy();
  }
});

test("retention removes only due rejected or deleted submissions and serializes competing workers", async () => {
  const old = await submission("rejected", expired);
  const tombstone = await submission("deleted", now);
  const pending = await submission("pending", expired);
  const approved = await submission("approved", expired);
  const recent = await submission("rejected", future);

  const results = await Promise.all([cleanExpiredSubmissions({ now }), cleanExpiredSubmissions({ now })]);
  assert.equal(results.reduce((sum, result) => sum + result.deleted, 0), 2);
  assert.deepEqual(calls.splice(0).sort(), [old.drive_file_id, tombstone.drive_file_id].sort());
  assert.equal(await exists(old), undefined);
  assert.equal(await exists(tombstone), undefined);
  for (const row of [pending, approved, recent]) assert.ok(await exists(row));
});

test("an unsafe folder or Drive failure preserves the row for a later run", async () => {
  const row = await submission("rejected", expired);
  safeFolder = false;
  try {
    await assert.rejects(cleanExpiredSubmissions({ now }), /Unsafe fixture quarantine/);
    assert.equal(calls.length, 0);
  } finally {
    safeFolder = true;
  }

  fail.add(row.drive_file_id);
  const result = await cleanExpiredSubmissions({ now });
  assert.equal(result.deferred, 1);
  assert.ok(await exists(row));
  fail.delete(row.drive_file_id);
  assert.equal((await cleanExpiredSubmissions({ now })).deleted, 1);
  assert.equal(await exists(row), undefined);
});

test("repeating a rejection preserves its deadline and approval clears it", async () => {
  const row = await submission("rejected", expired);
  const rejected = await update(row.id, "rejected", "", null);
  assert.equal(rejected.delete_after.getTime(), expired.getTime());
  const approved = await update(row.id, "approved", "", null);
  assert.equal(approved.delete_after, null);
});
