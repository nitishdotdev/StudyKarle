const test = require("node:test");
const assert = require("node:assert/strict");
const { createUploadOperationService } = require("../src/services/adminUploadOperationService");

function fixture() {
  const file = { buffer: Buffer.from("synthetic"), mimetype: "application/pdf" };
  const data = { uploadedBy: 9, subjectId: 2, unitId: 3, title: "Example", status: "published" };
  const rows = new Map();
  let storageCalls = 0, notes = 0, lookups = 0;
  let createdMarker, markedResult = null;
  let uploadFail = false, storeFail = false, lookupFail = false, commitFail = "", pauseStorage;
  const operations = {
    async claim(id, key) {
      if (rows.has(key)) return { created: false, operation: {...rows.get(key)} };
      const row = { id, state: "uploading", created_at: new Date() };
      rows.set(key, row); return { created: true, operation: {...row} };
    },
    async recordUncertain(id) { find(id).state = "storage_uncertain"; },
    async rememberStorage(id, result) {
      if (storeFail) throw new Error("synthetic journal unavailable");
      Object.assign(find(id), { state: "stored", storageId: result.driveFileId });
    },
    async commit(id) {
      const op = find(id);
      if (op.state === "committed") return op.note;
      if (commitFail === "before") throw new Error("synthetic transaction rollback");
      assert.equal(op.state, "stored");
      op.note = { id: ++notes };
      op.state = "committed";
      if (commitFail === "after") throw new Error("synthetic lost transaction response");
      return op.note;
    },
  };
  function find(id) { return [...rows.values()].find(row => row.id === id); }
  const storage = { async uploadFile(buffer, filename, mimeType, folder, marker) {
    storageCalls++;
    createdMarker = marker;
    if (pauseStorage) await pauseStorage;
    if (uploadFail) throw new Error("synthetic storage response unavailable");
    return { driveFileId: "fixture-object-" + storageCalls, sizeBytes: file.buffer.length };
  }, async findAdminUploadByMarker(marker, size, digest) {
    lookups++;
    assert.equal(marker, createdMarker);
    assert.equal(size, file.buffer.length);
    assert.match(digest, /^[0-9a-f]{64}$/);
    if (lookupFail) throw new Error("synthetic provider lookup unavailable");
    return markedResult;
  }};
  const upload = createUploadOperationService({ operations, storage });
  return {
    run: (metadata = data, options) => upload(file, "Example.pdf", metadata, options),
    counts: () => [storageCalls, notes],
    failUpload: () => { uploadFail = true; },
    failRemember: () => { storeFail = true; },
    failCommit: mode => { commitFail = mode; },
    pause: promise => { pauseStorage = promise; },
    states: () => [...rows.values()].map(row => row.state),
    age: () => { for (const row of rows.values()) row.created_at = new Date(Date.now() - 11 * 60 * 1000); },
    recover: () => { markedResult = { driveFileId: "fixture-recovered-object", sizeBytes: file.buffer.length }; },
    failLookup: (value) => { lookupFail = value; },
    lookups: () => lookups,
    marker: () => createdMarker,

  };
}

test("same actor/content/metadata retry returns one note; changed scope is distinct", async () => {
  const f = fixture();
  assert.equal((await f.run()).id, 1);
  assert.equal((await f.run()).id, 1);
  assert.deepEqual(f.counts(), [1, 1]);
  assert.equal((await f.run({ uploadedBy: 10, subjectId: 2, unitId: 3, title: "Example", status: "published" })).id, 2);
  assert.deepEqual(f.counts(), [2, 2]);
});
test("storage exception or lost journal write does not repeat a possibly successful upload", async () => {
  const a = fixture();
  a.failUpload();
  await assert.rejects(a.run(), { statusCode: 503 });
  await assert.rejects(a.run(), { statusCode: 409 });
  assert.deepEqual(a.states(), ["storage_uncertain"]);
  assert.deepEqual(a.counts(), [1, 0]);
  const b = fixture();
  b.failRemember();
  await assert.rejects(b.run(), /journal unavailable/);
  await assert.rejects(b.run(), { statusCode: 409 });
  assert.deepEqual(b.states(), ["uploading"]);
  assert.deepEqual(b.counts(), [1, 0]);
});
test("stored object resumes after database rollback or ambiguous successful commit", async () => {
  for (const mode of ["before", "after"]) {
    const f = fixture();
    f.failCommit(mode);
    await assert.rejects(f.run(), /synthetic/);
    f.failCommit("");
    assert.equal((await f.run()).id, 1);
    assert.equal((await f.run()).id, 1);
    assert.deepEqual(f.counts(), [1, 1]);
  }
});
test("same operation concurrent retry cannot cause an additional storage write", async () => {
  const f = fixture();
  let release;
  f.pause(new Promise(resolve => { release = resolve; }));
  const first = f.run();
  await Promise.resolve();
  await assert.rejects(f.run(), { statusCode: 409 });
  release();
  assert.equal((await first).id, 1);
  assert.deepEqual(f.counts(), [1, 1]);
});

test("single and bulk default descriptions cannot accidentally share a journal operation", async () => {
  const f = fixture();
  assert.equal((await f.run()).id, 1);
  assert.equal((await f.run(undefined, { defaultDescription: true })).id, 2);
  assert.equal((await f.run(undefined, { defaultDescription: true })).id, 2);
  assert.deepEqual(f.counts(), [2, 2]);
});

test("older uncertain operation reconciles only a positive marked object, never reuploads", async () => {
  const f = fixture();
  f.failUpload();
  await assert.rejects(f.run(), { statusCode: 503 });
  assert.match(f.marker(), /^[0-9a-f-]{36}$/);
  await assert.rejects(f.run(), { statusCode: 409 });
  assert.equal(f.lookups(), 0, "active operation is not reconciled early");
  f.age();
  await assert.rejects(f.run(), { statusCode: 409 });
  assert.deepEqual(f.counts(), [1, 0]);
  f.recover();
  assert.equal((await f.run()).id, 1);
  assert.equal((await f.run()).id, 1);
  assert.deepEqual(f.counts(), [1, 1]);
  assert.equal(f.lookups(), 2);
});

test("provider reconciliation outage preserves uncertain state until a confirmed retry", async () => {
  const f = fixture();
  f.failUpload();
  await assert.rejects(f.run(), { statusCode: 503 });
  f.age();
  f.failLookup(true);
  await assert.rejects(f.run(), { statusCode: 409 });
  assert.deepEqual(f.states(), ["storage_uncertain"]);
  assert.deepEqual(f.counts(), [1, 0]);
  f.failLookup(false);
  f.recover();
  assert.equal((await f.run()).id, 1);
  assert.deepEqual(f.states(), ["committed"]);
  assert.deepEqual(f.counts(), [1, 1]);
  assert.equal(f.lookups(), 2);
});
