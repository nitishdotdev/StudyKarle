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
  const batchRows = Array.from({length: 251}, (_, i) => ({
    drive_id: "migration-fixture-batch-" + i,
    parent_drive_id: "migration-fixture-root",
    name: "Migration batch fixture " + i + ".pdf",
    mime_type: "application/pdf", kind: "file",
  }));
  await db("drive_nodes").insert(batchRows);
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
  const identities = await db("drive_resource_ids").where({ storage_id: driveId }).first();
  assert.match(identities.resource_id, /^[0-9a-f-]{36}$/i);
  const identityMigration = require("../src/db/migrations/20261226000001_add_drive_resource_ids");
  await identityMigration.down(db); // retaining issued identities is intentional
  await identityMigration.up(db);
  assert.equal((await db("drive_resource_ids").where({ storage_id: driveId }).first()).resource_id, identities.resource_id);
  const identityModel = require("../src/models/driveResourceIdModel");
  const fixtureAnother = "migration-fixture-new-resource";
  await identityModel.ensure([driveId, fixtureAnother, driveId], db);
  const mapped = await identityModel.publicIds([driveId, fixtureAnother], db);
  assert.equal(mapped.size, 2);
  assert.equal(mapped.get(driveId), identities.resource_id);
  assert.notEqual(mapped.get(fixtureAnother), identities.resource_id);
  assert.equal(await identityModel.storageIdFor(mapped.get(driveId), db), driveId);
  assert.equal(await identityModel.storageIdFor(driveId, db), null);
  await identityModel.ensure([fixtureAnother], db);
  assert.equal((await identityModel.publicIds([fixtureAnother], db)).get(fixtureAnother), mapped.get(fixtureAnother));
  const batchIds = Array.from({ length: 251 }, (_, i) => "migration-fixture-batch-" + i);
  const before = await identityModel.publicIds(batchIds, db);
  assert.equal(before.size, batchIds.length);
  assert.equal(new Set(before.values()).size, batchIds.length);
  await identityModel.ensure(batchIds, db);
  assert.deepEqual(await identityModel.publicIds(batchIds, db), before);

  // A test-only fixture leaving/re-entering the mirror retains its issued ID.
  const node = await db("drive_nodes").where({ drive_id: fixtureAnother }).first();
  assert.equal(node, undefined);
  await db("drive_nodes").insert({ drive_id: fixtureAnother, parent_drive_id: "migration-fixture-root",
    name: "Returning fixture.pdf", mime_type: "application/pdf", kind: "file" });
  assert.equal(await identityModel.reconcileMirror(db), 0);
  await db("drive_nodes").where({ drive_id: fixtureAnother }).del();
  await db("drive_nodes").insert({ drive_id: fixtureAnother, parent_drive_id: "migration-fixture-root",
    name: "Returning fixture renamed.pdf", mime_type: "application/pdf", kind: "file" });
  await identityModel.ensure([fixtureAnother], db);
  assert.equal((await identityModel.publicIds([fixtureAnother], db)).get(fixtureAnother), mapped.get(fixtureAnother));

  const directId = "migration-fixture-direct-import";
  await db("drive_nodes").insert({ drive_id: directId, parent_drive_id: "migration-fixture-root",
    name: "Direct import fixture.pdf", mime_type: "application/pdf", kind: "file" });
  assert.equal(await identityModel.reconcileMirror(db), 1);
  assert.equal(await identityModel.reconcileMirror(db), 0);
  assert.ok((await identityModel.publicIds([directId], db)).has(directId));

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
