const assert = require("node:assert/strict");
const { test } = require("node:test");
const { checkRelease, inspectSchema } = require("../src/db/releaseCheck");

test("startup gate reads one snapshot and detects lock, drift and missing uniqueness", async () => {
  assert.equal(process.env.DB_HOST, "127.0.0.1");
  assert.match(process.env.DB_NAME || "", /^studykarle_course_test_[a-z0-9_]+$/);
  assert.ok(!process.env.DATABASE_URL);
  const db = require("knex")(require("../knexfile").development);
  const rollback = new Error("roll back synthetic drift");
  try {
    const observed = [];
    db.on("query", q => observed.push(q.sql));
    assert.deepEqual(await checkRelease(db), []);
    assert.ok(observed.some(sql => /repeatable read.*read only/i.test(sql)));
    assert.ok(!observed.some(sql => /^(insert|update|delete|alter|create|drop)/i.test(sql)));
    await assert.rejects(db.transaction(async trx => {
      await trx("knex_migrations_lock").update({ is_locked: 1 });
      await trx.raw("ALTER TABLE admin_upload_operations DROP CONSTRAINT admin_upload_operations_request_key_unique");
      await trx.raw("ALTER TABLE drive_resource_ids ALTER COLUMN resource_id DROP NOT NULL");
      await trx.raw("ALTER TABLE admin_upload_operations ALTER COLUMN request_key TYPE varchar(8), ALTER COLUMN storage_id TYPE varchar(199)");
      await trx.raw("ALTER TABLE drive_resource_ids ALTER COLUMN storage_id TYPE varchar(199)");
      const issues = await inspectSchema(trx);
      assert.ok(issues.includes("migration lock"));
      assert.ok(issues.includes("drive_resource_ids.resource_id"));
      assert.ok(issues.includes("missing unique key admin_upload_operations.request_key"));
      assert.ok(issues.includes("admin_upload_operations.request_key"));
      assert.ok(issues.includes("admin_upload_operations.storage_id"));
      assert.ok(issues.includes("drive_resource_ids.storage_id"));
      throw rollback;
    }), err => err === rollback);
    assert.deepEqual(await checkRelease(db), []);
  } finally {
    await db.destroy();
  }
});
