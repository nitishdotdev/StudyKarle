const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
if (process.env.DATABASE_URL || process.env.DB_HOST !== "127.0.0.1" || !/^studykarle_course_test_[a-z0-9_]+$/i.test(process.env.DB_NAME || "")) {
  throw new Error("Run only against a dedicated studykarle_course_test_ database");
}
process.env.NODE_ENV = "test";
const db = require("../src/config/db");
const operations = require("../src/models/adminUploadOperationModel");
const { createUploadOperationService } = require("../src/services/adminUploadOperationService");

test("actual synthetic database commits mapping, note and operation together; repeat retry preserves identity", async (t) => {
  const suffix = randomUUID();
  const [actor] = await db("users").insert({ name: "Fixture administrator", email: suffix + "@example.invalid", role: "admin" }).returning("*");
  const [year] = await db("years").insert({ label: "Fixture " + suffix, order_index: 1000 }).returning("*");
  const [semester] = await db("semesters").insert({ year_id: year.id, label: "Fixture", order_index: 1000 }).returning("*");
  const [subject] = await db("subjects").insert({ semester_id: semester.id, name: "Fixture" }).returning("*");
  const [unit] = await db("units").insert({ subject_id: subject.id, name: "Fixture" }).returning("*");
  const storageId = "synthetic-upload-" + suffix;
  t.after(async () => {
    await db("admin_upload_operations").where({ actor_id: actor.id }).del();
    await db("notes").where({ drive_file_id: storageId }).del();
    await db("drive_resource_ids").where({ storage_id: storageId }).del();
    await db("years").where({ id: year.id }).del();
    await db("users").where({ id: actor.id }).del();
  });
  let calls = 0, lookups = 0, operationMarker;
  let failOnce = true;
  const file = { buffer: Buffer.from("synthetic"), mimetype: "application/pdf" };
  // Force an actual SQL FK failure inside the journal transaction on the
  // first attempt. The upload service itself passes the intended metadata
  // unchanged: this fixture wraps the model to inject one transient failure.
  const failCommitOnce = { ...operations, async commit(id, data) {
    if (failOnce) {
      failOnce = false;
      return operations.commit(id, { ...data, unitId: -1 });
    }
    return operations.commit(id, data);
  }};
  const upload = createUploadOperationService({ operations: failCommitOnce, storage: {
    async uploadFile(buffer, filename, mimeType, folder, marker) {
      calls++;
      operationMarker = marker;
      throw new Error("Synthetic provider response uncertain");
    },
    async findAdminUploadByMarker(marker, size, digest) {
      lookups++;
      assert.equal(marker, operationMarker);
      assert.equal(size, file.buffer.length);
      assert.match(digest, /^[a-f0-9]{64}$/);
      return { driveFileId: storageId, sizeBytes: size };
    },
  } });
  const data = { uploadedBy: actor.id, subjectId: subject.id, unitId: unit.id, title: "Fixture", status: "published" };
  await assert.rejects(upload(file, "Fixture.pdf", data), { statusCode: 503 });
  assert.equal(calls, 1);
  assert.equal((await db("admin_upload_operations").where({ actor_id: actor.id }).first()).state, "storage_uncertain");
  await db("admin_upload_operations").where({ actor_id: actor.id })
    .update({ updated_at: new Date(Date.now() - 11 * 60 * 1000) });
  await assert.rejects(upload(file, "Fixture.pdf", data));
  assert.equal(lookups, 1);
  assert.equal(calls, 1);
  const pending = await db("admin_upload_operations").where({ actor_id: actor.id }).first();
  assert.equal(pending.state, "stored");
  assert.equal(pending.note_id, null);
  assert.equal(await db("notes").where({ drive_file_id: storageId }).first(), undefined);
  assert.equal(await db("drive_resource_ids").where({ storage_id: storageId }).first(), undefined);
  const one = await upload(file, "Fixture.pdf", data);
  const two = await upload(file, "Fixture.pdf", data);
  assert.equal(one.id, two.id);
  assert.equal(calls, 1);
  const op = await db("admin_upload_operations").where({ actor_id: actor.id }).first();
  assert.equal(op.state, "committed");
  assert.equal(op.note_id, one.id);
  assert.equal(op.storage_id, storageId);
  assert.ok(await db("drive_resource_ids").where({ storage_id: storageId }).first());
  assert.equal(Number(await db("notes").where({ drive_file_id: storageId }).count("* as count").then(r => r[0].count)), 1);
  // Synthetic note removal deliberately does not erase durable operation identity.
  await db("notes").where({ id: one.id }).del();
  await assert.rejects(upload(file, "Fixture.pdf", data), { statusCode: 409 });
  assert.equal(calls, 1);
  assert.equal(await db("notes").where({ drive_file_id: storageId }).first(), undefined);
});
test.after(() => db.destroy());
