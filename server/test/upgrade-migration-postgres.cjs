const assert = require("node:assert/strict");
const { readdirSync } = require("node:fs");
const { join } = require("node:path");

if (process.env.DATABASE_URL || !/^studykarle_course_test_(upgrade|recovery)$/.test(process.env.DB_NAME || "")) {
  throw new Error("Use an isolated upgrade or recovery test database");
}
const db = require("knex")(require("../knexfile").development);
const featureMigration = "20261130000001_public_discovery_and_guest_workflows.js";
const email = "migration-fixture@example.invalid";
const reference = "SK-MIGRATIONFIXTURE";
const proof = Buffer.from("synthetic checkout proof");
const driveId = "migration-fixture-file";

async function seedBaseline() {
  const migrations = readdirSync(join(__dirname, "../src/db/migrations"))
    .filter((name) => name.endsWith(".js") && name < featureMigration).sort();
  for (const name of migrations) await db.migrate.up({ name });
  assert.equal(await db.schema.hasColumn("payment_requests", "guest_email"), false);
  const [student] = await db("users").insert({ name: "Migration Fixture", email, role: "student" }).returning("id");
  const [payment] = await db("payment_requests").insert({
    user_id: student.id,
    payment_reference: reference,
    status: "approved",
    proof_bytes: proof,
    proof_size_bytes: proof.length,
  }).returning("id");
  await db("semester_access").insert({
    user_id: student.id,
    payment_request_id: payment.id,
    ends_at: new Date("2040-01-01T00:00:00Z"),
  });
  await db("drive_nodes").insert({
    drive_id: driveId,
    parent_drive_id: "migration-fixture-root",
    name: "Migration fixture.pdf",
    mime_type: "application/pdf",
    kind: "file",
  });
}

async function assertHistoricalRecords() {
  const user = await db("users").where({ email }).first();
  const payment = await db("payment_requests").where({ payment_reference: reference }).first();
  const entitlement = await db("semester_access").where({ user_id: user.id }).first();
  const file = await db("drive_nodes").where({ drive_id: driveId }).first();
  assert.equal(user.role, "student");
  assert.equal(payment.user_id, user.id);
  assert.equal(payment.status, "approved");
  assert.deepEqual(payment.proof_bytes, proof);
  assert.equal(entitlement.payment_request_id, payment.id);
  assert.equal(entitlement.revoked_at, null);
  assert.equal(file.parent_drive_id, "migration-fixture-root");
}

async function upgrade() {
  await assertHistoricalRecords();
  const [, applied] = await db.migrate.latest();
  assert.ok(applied.includes(featureMigration));
  await assertHistoricalRecords();
  const user = await db("users").where({ email }).first();
  assert.equal(user.must_change_password, false);
  assert.equal(user.temporary_password_expires_at, null);
  assert.ok(await db.schema.hasTable("community_submissions"));
  assert.ok(await db.schema.hasTable("feedback"));
  const [guest] = await db("payment_requests").insert({
    payment_reference: "SK-NEWGUESTFIXTURE",
    guest_email: "guest-fixture@example.invalid",
  }).returning("*");
  assert.equal(guest.user_id, null);
  assert.equal(guest.provisioning_status, "not_required");
  const [, repeated] = await db.migrate.latest();
  assert.deepEqual(repeated, []);
}

async function main() {
  try {
    if (process.argv[2] === "seed") await seedBaseline();
    else if (process.argv[2] === "upgrade") await upgrade();
    else throw new Error("Expected seed or upgrade");
    console.log("Migration fixture phase passed: " + process.argv[2]);
  } finally {
    await db.destroy();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
