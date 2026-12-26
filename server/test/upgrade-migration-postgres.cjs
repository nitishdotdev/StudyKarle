const assert = require("node:assert/strict");
const { readdirSync, readFileSync, realpathSync } = require("node:fs");
const { spawnSync } = require("node:child_process");
const { join, dirname, delimiter } = require("node:path");

if (process.env.DATABASE_URL || process.env.DB_HOST !== "127.0.0.1" || !/^studykarle_course_test_(upgrade|recovery)$/.test(process.env.DB_NAME || "")) {
  throw new Error("Use an isolated upgrade or recovery test database");
}
const db = require("knex")(require("../knexfile").development);
const featureMigration = "20261130000001_public_discovery_and_guest_workflows.js";
const email = "migration-fixture@example.invalid";
const fixturePassword = "SyntheticMigrationPassword1!";
const reference = "SK-MIGRATIONFIXTURE";
const proof = Buffer.from("synthetic checkout proof");
const driveId = "migration-fixture-file";
process.env.GOOGLE_DRIVE_FOLDER_ID = "empty-configured-library-fixture";

async function seedBaseline() {
  const migrations = readdirSync(join(__dirname, "../src/db/migrations"))
    .filter((name) => name.endsWith(".js") && name < featureMigration).sort();
  for (const name of migrations) await db.migrate.up({ name });
  assert.equal(await db.schema.hasColumn("payment_requests", "guest_email"), false);
  const [student] = await db("users").insert({ name: "Migration Fixture", email, role: "student",
    password_hash: await require("bcryptjs").hash(fixturePassword, 10) }).returning("id");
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
    path: "Year 1/Migration fixture.pdf",
    mime_type: "application/pdf",
    kind: "file",
  });
  await db("saved_files").insert({ user_id: student.id, drive_id: driveId });
  const batchRows = Array.from({length: 251}, (_, i) => ({
    drive_id: "migration-fixture-batch-" + i,
    parent_drive_id: "migration-fixture-root",
    name: "Migration batch fixture " + i + ".pdf",
    mime_type: "application/pdf", kind: "file",
  }));
  await db("drive_nodes").insert(batchRows);
  await db("pdf_activity").insert([
    { user_id: student.id, activity_type: "pdf_opened", resource_type: "drive",
      pdf_id: "historical-drive-fixture", pdf_name: "Historical Drive fixture.pdf" },
    { user_id: student.id, activity_type: "pdf_opened", resource_type: "note",
      pdf_id: "987654321", pdf_name: "Legacy numeric note fixture.pdf" },
  ]);
  const [year] = await db("years").insert({ label: "Migration fixture year", order_index: 902, drive_folder_id: "historical-year-folder-fixture" }).returning("id");
  const [semester] = await db("semesters").insert({ year_id: year.id, label: "Fixture term", order_index: 1 }).returning("id");
  const [subject] = await db("subjects").insert({ semester_id: semester.id, name: "Fixture subject" }).returning("id");
  await db("notes").insert({ subject_id: subject.id, title: "Legacy note fixture",
    drive_file_id: "historical-note-drive-fixture", status: "published" });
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
  assert.equal(new Date(entitlement.ends_at).toISOString(), "2040-01-01T00:00:00.000Z");
  assert.equal(file.parent_drive_id, "migration-fixture-root");
  assert.equal((await db("saved_files").where({ user_id: user.id, drive_id: driveId })).length, 1);
}

// Each application phase runs in a fresh process, never a production
// process. Only the explicitly selected, checked-out server source and
// synthetic database settings are passed to it.
function verifyApplication(serverDirectory, mode, applicationId) {
  const fixture = join(__dirname, "application-rollback-fixture.cjs");
  const directory = realpathSync(serverDirectory);
  const lock = JSON.parse(readFileSync(join(directory, "package-lock.json")));
  const installed = JSON.parse(readFileSync(join(directory, "node_modules/multer/package.json")));
  assert.equal(installed.version, lock.packages["node_modules/multer"].version,
    "each fixture uses its own pinned multipart dependency");
  const env = {
    PATH: process.env.PATH || "",
    NODE_PATH: join(directory, "node_modules"),
    NODE_ENV: "test", DB_HOST: "127.0.0.1", DB_PORT: process.env.DB_PORT,
    DB_NAME: process.env.DB_NAME, DB_USER: process.env.DB_USER,
    ...(process.env.DB_PASSWORD && { DB_PASSWORD: process.env.DB_PASSWORD }),
    JWT_SECRET: "synthetic-migration-jwt-only", CSRF_SECRET: "synthetic-migration-csrf-only",
    COOKIE_NAME: "studykarle_token", GOOGLE_DRIVE_FOLDER_ID: "migration-fixture-root",
    RESEND_API_KEY: "re_fixture_no_send", DRIVE_SYNC_ON_START: "false",
  };
  // Preserve the pinned previous application's historical Node20 runtime
  // independently of the candidate runtime being evaluated.
  const historical = mode.startsWith("legacy-");
  const executable = historical ? process.env.BASELINE_NODE : process.execPath;
  assert.ok(executable, "pinned historical Node executable required");
  if (historical) {
    const version = spawnSync(executable, ["--version"], { encoding: "utf8", timeout: 5000 });
    assert.equal(version.stdout.trim(), "v20.20.2", "baseline uses its exact historical runtime");
    env.PATH = dirname(executable) + delimiter + env.PATH;
  }
  const result = spawnSync(executable, [fixture, directory, mode, applicationId || driveId], {
    cwd: directory, env, stdio: "inherit", timeout: 45000,
  });
  assert.equal(result.status, 0, "isolated application fixture process must succeed: " + mode);
}

let identityDb;
async function upgrade() {
  await assertHistoricalRecords();
  const historicalName = "20261226000002_backfill_historical_drive_resource_ids.js";
  const identityName = "20261226000001_add_drive_resource_ids.js";
  const previousDirectory = process.env.BASELINE_APP_DIR;
  assert.ok(previousDirectory, "pinned previous application checkout required");
  const currentDirectory = join(__dirname, "..");

  const beforeHistorical = readdirSync(join(__dirname, "../src/db/migrations"))
    .filter(name => name.endsWith(".js") && name >= featureMigration && name < historicalName).sort();
  for (const name of beforeHistorical.filter(name => name < identityName)) await db.migrate.up({ name });
  assert.equal(await db.schema.hasTable("drive_resource_ids"), false);
  verifyApplication(previousDirectory, "legacy-before-upgrade", driveId);
  await assertHistoricalRecords();
  await db.migrate.up({ name: identityName });
  assert.ok(beforeHistorical.includes(featureMigration));
  // Stage a real synthetic historical payment reference before the new
  // backfill; this exercises automatic upgrade rather than only catch-up.
  await db("payment_requests").where({ payment_reference: reference })
    .update({ requested_drive_id: "historical-payment-drive-fixture" });
  const [, applied] = await db.migrate.latest();
  assert.ok(applied.includes(historicalName));
  assert.ok(applied.includes("20261226000004_complete_folder_resource_ids.js"));
  const mappedRoot = await db("drive_resource_ids").where({ storage_id: "empty-configured-library-fixture" }).first();
  const mappedFolder = await db("drive_resource_ids").where({ storage_id: "historical-year-folder-fixture" }).first();
  assert.ok(mappedRoot?.resource_id);
  assert.ok(mappedFolder?.resource_id);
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
  // Initialize expected sanitized application configuration before any model
  // imports cache the application environment.
  process.env.NODE_ENV = "test";
  process.env.JWT_SECRET = "synthetic-migration-jwt-only";
  process.env.CSRF_SECRET = "synthetic-migration-csrf-only";
  process.env.COOKIE_NAME = "studykarle_token";
  process.env.GOOGLE_DRIVE_FOLDER_ID = "migration-fixture-root";
  const identityModel = require("../src/models/driveResourceIdModel");
  identityDb = require("../src/config/db");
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

  const historicalIds = ["migration-fixture-root", "historical-drive-fixture", "historical-note-drive-fixture"];
  const historicalBefore = await identityModel.publicIds(historicalIds, db);
  assert.equal(historicalBefore.size, historicalIds.length);
  assert.equal((await identityModel.publicIds(["987654321"], db)).size, 0,
    "numeric legacy note activity remains a note reference, not a Drive id");
  // A persisted payment's resource reference may originate outside the current
  // mirror. Ensure catch-up backfill preserves the payment and maps only its
  // known Drive reference, without changing approval or entitlement state.
  const paymentIdentity = (await identityModel.publicIds(["historical-payment-drive-fixture"], db)).get("historical-payment-drive-fixture");
  assert.ok(paymentIdentity, "historical payment reference mapped in automatic upgrade");
  const historicalMigration = require("../src/db/migrations/20261226000002_backfill_historical_drive_resource_ids");
  await historicalMigration.down(db);
  await historicalMigration.up(db);
  assert.deepEqual(await identityModel.publicIds(historicalIds, db), historicalBefore);
  await historicalMigration.up(db);
  assert.equal((await identityModel.publicIds(["historical-payment-drive-fixture"], db)).get("historical-payment-drive-fixture"), paymentIdentity);
  await assertHistoricalRecords();
  const folderMigration = require("../src/db/migrations/20261226000004_complete_folder_resource_ids");
  await folderMigration.down(db); await folderMigration.up(db);
  assert.equal((await db("drive_resource_ids").where({ storage_id: "empty-configured-library-fixture" }).first()).resource_id, mappedRoot.resource_id);
  const [, repeated] = await db.migrate.latest();
  assert.deepEqual(repeated, []);
  verifyApplication(currentDirectory, "uuid-after-upgrade", identities.resource_id);
  await assertHistoricalRecords();
  verifyApplication(previousDirectory, "legacy-application-rollback", driveId);
  await assertHistoricalRecords();
  assert.equal((await identityModel.publicIds([driveId], db)).get(driveId), identities.resource_id);
  verifyApplication(currentDirectory, "uuid-reapplied", identities.resource_id);
  await assertHistoricalRecords();
  assert.equal((await identityModel.publicIds([driveId], db)).get(driveId), identities.resource_id);

}

async function main() {
  try {
    if (process.argv[2] === "seed") await seedBaseline();
    else if (process.argv[2] === "upgrade") await upgrade();
    else throw new Error("Expected seed or upgrade");
    console.log("Migration fixture phase passed: " + process.argv[2]);
  } finally {
    if (identityDb) await identityDb.destroy();
    await db.destroy();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
