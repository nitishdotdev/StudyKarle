const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { randomUUID } = require("node:crypto");

if (process.env.DATABASE_URL || !/^studykarle_course_test_[a-z0-9_]+$/i.test(process.env.DB_NAME || "")) {
  throw new Error("Run against a dedicated studykarle_course_test_ database");
}
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "community_orphan_test_secret";
process.env.GOOGLE_DRIVE_FOLDER_ID = "orphan-library-fixture";
process.env.GOOGLE_COMMUNITY_REVIEW_FOLDER_ID = "orphan-review-fixture";

const db = require("../src/config/db");
const FOLDER = "orphan-review-fixture";
const prefix = "orphan-" + randomUUID();
const hour = 60 * 60 * 1000;

// In-memory Drive model. "inject-fail-" ids make the database trigger below raise,
// which simulates a write failure after a successful Drive upload.
const driveFiles = new Map();
const deleteCalls = [];
const control = {
  nextPrefix: "ok-",
  lastUploadId: null,
  failUpload: false,
  failFolderCheck: false,
  failNextCompensation: false,
};

require.cache[require.resolve("../src/services/driveService")] = {
  exports: {
    async assertPrivateReviewFolder(folder, library) {
      assert.equal(folder, FOLDER);
      assert.equal(library, "orphan-library-fixture");
      if (control.failFolderCheck) throw new Error("Synthetic folder verification failure");
    },
    async uploadFile(buffer, filename, mimeType, folder) {
      assert.equal(folder, FOLDER);
      if (control.failUpload) throw new Error("Synthetic Drive upload failure");
      const id = control.nextPrefix + randomUUID();
      driveFiles.set(id, { id, createdTime: new Date().toISOString(), parents: [FOLDER] });
      control.lastUploadId = id;
      return { driveFileId: id };
    },
    async deleteQuarantinedFile(id, folder) {
      assert.equal(folder, FOLDER);
      deleteCalls.push(id);
      if (control.failNextCompensation && id === control.lastUploadId) {
        control.failNextCompensation = false;
        throw new Error("Synthetic Drive delete failure");
      }
      driveFiles.delete(id);
    },
    async listChildren(folder) {
      assert.equal(folder, FOLDER);
      return [...driveFiles.values()];
    },
  },
};

const { create } = require("../src/services/communitySubmissionService");
const { reconcileReviewUploads } = require("../src/services/communityReconciliationService");

const pdf = { buffer: Buffer.from("%PDF-1.4 fixture"), mimetype: "application/pdf", originalname: "notes.pdf", size: 16 };

function submit(title) {
  return create(null, title, pdf);
}

async function rowFor(title) {
  return db("community_submissions").where({ title }).first();
}

before(async () => {
  await db.raw(`
    CREATE OR REPLACE FUNCTION studykarle_orphan_test_fail() RETURNS trigger AS $$
    BEGIN RAISE EXCEPTION 'synthetic update failure'; END; $$ LANGUAGE plpgsql;
  `);
  await db.raw(`
    DROP TRIGGER IF EXISTS studykarle_orphan_test_fail ON community_submissions;
    CREATE TRIGGER studykarle_orphan_test_fail BEFORE UPDATE ON community_submissions
    FOR EACH ROW WHEN (NEW.drive_file_id LIKE 'inject-fail-%')
    EXECUTE FUNCTION studykarle_orphan_test_fail();
  `);
});

after(async () => {
  try {
    await db.raw("DROP TRIGGER IF EXISTS studykarle_orphan_test_fail ON community_submissions");
    await db.raw("DROP FUNCTION IF EXISTS studykarle_orphan_test_fail()");
    await db("community_submissions").whereLike("title", prefix + "%").del();
    await db("community_submissions").whereLike("drive_file_id", "approved-%").del();
  } finally {
    await db.destroy();
  }
});

test("a successful upload stores exactly one pending row keyed by the Drive file id", async () => {
  const title = prefix + " happy path";
  control.nextPrefix = "ok-";
  const row = await submit(title);
  assert.equal(row.status, "pending");
  assert.equal(row.drive_file_id, control.lastUploadId);
  const count = await db("community_submissions").where({ title }).count("id as n");
  assert.equal(Number(count[0].n), 1);
});

test("a database failure after the Drive upload deletes the file and keeps no row", async () => {
  const title = prefix + " db failure";
  control.nextPrefix = "inject-fail-";
  const callsBefore = deleteCalls.length;
  try {
    await assert.rejects(submit(title), (error) => error.statusCode === 503);
  } finally {
    control.nextPrefix = "ok-";
  }

  assert.equal(await rowFor(title), undefined, "no reservation or pending row remains");
  const compensated = deleteCalls.slice(callsBefore);
  assert.deepEqual(compensated, [control.lastUploadId]);
  assert.ok(!driveFiles.has(control.lastUploadId), "the uploaded file was removed from the review folder");
});

test("a failed compensation leaves an unreferenced file that reconciliation removes only after the grace period", async () => {
  const title = prefix + " compensation failure";
  control.nextPrefix = "inject-fail-";
  control.failNextCompensation = true;
  try {
    await assert.rejects(submit(title), (error) => error.statusCode === 503);
  } finally {
    control.nextPrefix = "ok-";
    control.failNextCompensation = false;
  }
  const stranded = control.lastUploadId;
  assert.ok(driveFiles.has(stranded), "file survives the failed compensation");
  assert.equal(await rowFor(title), undefined);

  const withinGrace = await reconcileReviewUploads({ now: new Date(Date.now() + hour / 2) });
  assert.equal(withinGrace.orphanFiles, 0, "a file inside the grace period is kept");
  assert.ok(driveFiles.has(stranded));

  const afterGrace = await reconcileReviewUploads({ now: new Date(Date.now() + 2 * hour) });
  assert.ok(afterGrace.orphanFiles >= 1);
  assert.ok(!driveFiles.has(stranded), "the orphaned file is removed after the grace period");
});

test("a Drive upload failure creates no database row", async () => {
  const title = prefix + " upload failure";
  control.failUpload = true;
  try {
    await assert.rejects(submit(title), (error) => error.statusCode === 503);
  } finally {
    control.failUpload = false;
  }
  assert.equal(await rowFor(title), undefined);
});

test("reconciliation removes stale reservations and unreferenced files, never approved or moved files", async () => {
  const stale = prefix + " stale reservation";
  await db("community_submissions").insert({
    title: stale, drive_file_id: "reserved-upload-" + randomUUID(), original_filename: "n.pdf",
    mime_type: "application/pdf", size_bytes: 16, status: "uploading",
    created_at: new Date(Date.now() - 3 * hour),
  });

  const approvedId = "approved-" + randomUUID();
  driveFiles.set(approvedId, { id: approvedId, createdTime: new Date(Date.now() - 3 * hour).toISOString(), parents: [FOLDER] });
  await db("community_submissions").insert({
    title: prefix + " approved", drive_file_id: approvedId, original_filename: "a.pdf",
    mime_type: "application/pdf", size_bytes: 16, status: "approved",
  });

  // A file moved out of the review folder is not returned by listChildren at all.
  const movedId = "moved-" + randomUUID();
  const orphanId = "orphan-" + randomUUID();
  driveFiles.set(orphanId, { id: orphanId, createdTime: new Date(Date.now() - 3 * hour).toISOString(), parents: [FOLDER] });

  const callsBefore = deleteCalls.length;
  const result = await reconcileReviewUploads({ now: new Date() });
  assert.equal(result.skipped, false);
  assert.ok(result.staleReservations >= 1);
  assert.equal(await rowFor(stale), undefined);
  assert.ok(driveFiles.has(approvedId), "approved file kept");
  assert.ok(!driveFiles.has(orphanId), "unreferenced old file removed");
  const deleted = deleteCalls.slice(callsBefore);
  assert.ok(!deleted.includes(approvedId));
  assert.ok(!deleted.includes(movedId));
  const approvedRow = await db("community_submissions").where({ drive_file_id: approvedId }).first();
  assert.ok(approvedRow, "approved row kept");
  assert.equal(approvedRow.status, "approved");
});

test("reconciliation does nothing when the review folder cannot be verified", async () => {
  const sentinel = "unverified-" + randomUUID();
  driveFiles.set(sentinel, { id: sentinel, createdTime: new Date(Date.now() - 5 * hour).toISOString(), parents: [FOLDER] });
  const callsBefore = deleteCalls.length;
  control.failFolderCheck = true;
  try {
    await assert.rejects(reconcileReviewUploads({ now: new Date() }), /folder verification/);
  } finally {
    control.failFolderCheck = false;
  }
  assert.equal(deleteCalls.length, callsBefore);
  assert.ok(driveFiles.has(sentinel));
});
