// Executed in fresh processes during the guarded upgrade/recovery rehearsal.
const assert = require("node:assert/strict");
const { join } = require("node:path");
const { realpathSync } = require("node:fs");
if (process.env.DATABASE_URL || process.env.DB_HOST !== "127.0.0.1" ||
    !/^studykarle_course_test_(upgrade|recovery)$/.test(process.env.DB_NAME || "")) {
  throw new Error("Require dedicated local rollback fixture database");
}
const directory = realpathSync(process.argv[2]);
const mode = process.argv[3];
const resource = process.argv[4];
const current = ["uuid-after-upgrade", "uuid-reapplied"].includes(mode);
assert.ok(current || ["legacy-before-upgrade", "legacy-application-rollback"].includes(mode));
const storageFixture = "migration-fixture-file";
const email = "migration-fixture@example.invalid";
const password = "SyntheticMigrationPassword1!";
const appDb = require(join(directory, "src/config/db"));
const drive = require(join(directory, "src/services/driveService"));
const app = require(join(directory, "src/app"));
const original = drive.streamFile;
let received = 0;
drive.streamFile = async (id, response) => {
  assert.equal(id, storageFixture);
  received++;
  response.status(200).end("%PDF-synthetic-migration");
};

async function main() {
  let listener;
  try {
    listener = app.listen(0, "127.0.0.1");
    await new Promise((resolve, reject) => listener.once("listening", resolve).once("error", reject));
    const origin = "http://127.0.0.1:" + listener.address().port;
    const csrf = await fetch(origin + "/api/csrf-token");
    const csrfToken = (await csrf.json()).data.csrfToken;
    const csrfCookie = csrf.headers.get("set-cookie").split(";")[0];
    const login = await fetch(origin + "/api/auth/login", { method: "POST", headers: {
      cookie: csrfCookie, "x-csrf-token": csrfToken, "x-requested-with": "XMLHttpRequest", "content-type": "application/json",
    }, body: JSON.stringify({ email, password }) });
    assert.equal(login.status, 200, mode + ": historical synthetic account can authenticate");
    const cookies = login.headers.getSetCookie?.() || [login.headers.get("set-cookie")];
    const session = cookies.find(value => value?.startsWith("studykarle_token=")).split(";")[0];
    const request = path => fetch(origin + path, { headers: { cookie: session } });
    const metadata = await request("/api/drive/files/" + resource);
    assert.equal(metadata.status, 200);
    const serialized = await metadata.text();
    const node = JSON.parse(serialized).data.node;
    assert.equal(node.nodeId, resource);
    assert.equal(node.protected, true);
    assert.equal(node.canPreview, true);
    assert.equal(node.canDownload, false);
    assert.equal(serialized.includes(storageFixture), !current, "rollback restores legacy representation, not safe for release");
    const saved = await request("/api/saved");
    assert.equal(saved.status, 200);
    assert.ok((await saved.json()).data.files.some(file => file.driveId === resource));
    const search = await request("/api/search?q=Migration%20fixture.pdf");
    assert.equal(search.status, 200);
    assert.ok((await search.json()).data.some(item => item.nodeId === resource));
    const preview = await request("/api/drive/files/" + resource + "/preview");
    assert.equal(preview.status, 200);
    assert.equal(await preview.text(), "%PDF-synthetic-migration");
    assert.equal((await request("/api/drive/files/" + resource + "/download")).status, 403);
    if (current) assert.equal((await request("/api/drive/files/" + storageFixture)).status, 404);
    assert.equal(received, 1);
    console.log("Application historical-account rehearsal passed: " + mode);
  } finally {
    drive.streamFile = original;
    if (listener) {
      listener.closeAllConnections();
      await new Promise(resolve => listener.close(resolve));
    }
    await appDb.destroy();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
