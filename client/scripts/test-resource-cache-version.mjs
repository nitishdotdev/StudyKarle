import { test } from "node:test";
import assert from "node:assert/strict";
import { readRecentResources, rememberResource, clearRecentResources } from "../src/utils/recentResources.js";
import { putCachedNotes, readCachedNotes, putCachedNote, readCachedNote, clearCachedNotes } from "../src/utils/offlineNoteCache.js";
const resource = "202ac320-4af0-4ed8-b963-087c9027aa21";
const raw = "legacy-storage-fixture";
class Storage {
  constructor(entries = []) { this.data = new Map(entries); }
  get length() { return this.data.size; }
  key(index) { return Array.from(this.data.keys())[index] ?? null; }
  getItem(key) { return this.data.get(key) ?? null; }
  setItem(key, value) { this.data.set(key, String(value)); }
  removeItem(key) { this.data.delete(key); }
}
const uuidOptions = storage => ({ storage, identityVersion: "uuid-v4" });

test("coordinated UUID default rejects obsolete raw metadata without a fallback", () => {
  const storage = new Storage();
  assert.deepEqual(rememberResource({ nodeId: raw, name: "Legacy" }, 11, { storage }), []);
  putCachedNotes(11, { files: [{ driveId: raw }] }, { storage });
  assert.deepEqual(readCachedNotes(11, { storage }).files, []);
  assert.ok(!JSON.stringify([...storage.data]).includes(raw));
});
test("strict recent history deletes obsolete cache keys, ignores invalid ids and scopes current history", () => {
  const storage = new Storage([
    ["studykarle:public-recent", raw],
    ["studykarle:student-recent:11", raw],
    ["studykarle:student-recent:12", raw],
    ["studykarle:unrelated", "keep"]
  ]);
  const options = uuidOptions(storage);
  assert.deepEqual(rememberResource({ nodeId: raw, name: "Legacy" }, 11, options), []);
  assert.equal(rememberResource({ nodeId: resource.toUpperCase(), name: "New", driveId: raw, slug: raw }, 11, options)[0].nodeId, resource);
  assert.equal(readRecentResources(12, options).length, 0);
  assert.equal(readRecentResources(null, options).length, 0);
  assert.equal(readRecentResources(11, options)[0].nodeId, resource);
  assert.equal(storage.getItem("studykarle:unrelated"), "keep");
  assert.equal(JSON.stringify([...storage.data]), JSON.stringify([["studykarle:unrelated","keep"],["studykarle:student-recent-uuid-v4:11",JSON.stringify([{nodeId:resource,name:"New",kind:"file"}])]]));
  clearRecentResources(11, options);
  assert.equal(readRecentResources(11, options).length, 0);
});
test("strict offline notes keep numeric note IDs; drop raw or malformed file IDs and old caches", () => {
  const storage = new Storage([
    ["studykarle:notes:11", raw], ["studykarle:note:12:orphan", raw], ["other", "keep"]
  ]);
  const options = uuidOptions(storage);
  assert.ok(putCachedNotes(11, { files: [
    { driveId: raw, name: "Legacy" }, { driveId: resource, name: "New", storageId: raw, canDownload: true, accessCode: raw }
  ], notes: [{id: raw}, {id:[1]}, {id:42, title: "Note", driveId: raw, canDownload: true}] }, options));
  const cached = readCachedNotes(11, options);
  assert.deepEqual(cached.files.map(file => file.driveId), [resource]);
  assert.deepEqual(cached.notes.map(note => note.id), ["42"]);
  assert.equal(cached.files[0].canDownload, false);
  assert.equal(cached.files[0].accessCode, null);
  assert.equal(cached.notes[0].canDownload, false);
  assert.equal(readCachedNotes(12, options), null);
  assert.ok(!JSON.stringify([...storage.data]).includes(raw));
  assert.equal(storage.getItem("other"), "keep");
  assert.ok(!putCachedNote(11, {id: raw}, options));
  assert.ok(putCachedNote(11, {id: 99, title:"Unlisted"}, options));
  assert.equal(readCachedNote(11, 99, options).note.id, "99");
  assert.equal(readCachedNote(11, raw, options), null);
  assert.ok(putCachedNote(12, {id: 99}, options));
  clearCachedNotes(11, options);
  assert.equal(readCachedNote(11, 99, options), null);
  assert.equal(readCachedNotes(11, options), null);
  assert.equal(readCachedNote(12, 99, options).note.id, "99");
});
test("strict readers revalidate stored metadata and reject corrupted records", () => {
  const storage = new Storage([
    ["studykarle:student-recent-uuid-v4:11", JSON.stringify([{nodeId: raw,name:"Legacy"},{nodeId:resource,name:"New",storageId:raw}])],
    ["studykarle:notes-uuid-v4:11", JSON.stringify({notes: {}, files:[{driveId:raw},{driveId:resource,storageId:raw}]})],
    ["studykarle:note-uuid-v4:11:42", JSON.stringify({note:{id:raw}})]
  ]);
  const options = uuidOptions(storage);
  assert.deepEqual(readRecentResources(11, options).map(item => item.nodeId), [resource]);
  assert.deepEqual(readCachedNotes(11, options).files.map(item => item.driveId), [resource]);
  assert.equal(readCachedNote(11, 42, options), null);
  assert.ok(!JSON.stringify([...storage.data]).includes(raw));
});

test("unsupported explicit cache versions fail closed, never fall through to the legacy namespace", () => {
  const storage = new Storage();
  rememberResource({nodeId:raw,name:"Legacy"}, 11, {storage});
  putCachedNotes(11, {files:[{driveId:raw}]}, {storage});
  putCachedNote(11, {id:42}, {storage});
  const before = [...storage.data];
  for (const identityVersion of ["uuid-v5", "typo", "", null, undefined, false]) {
    const options = {storage, identityVersion};
    assert.deepEqual(readRecentResources(11, options), []);
    assert.deepEqual(rememberResource({nodeId:raw,name:"No"}, 11, options), []);
    clearRecentResources(11, options);
    assert.equal(readCachedNotes(11, options), null);
    assert.equal(putCachedNotes(11, {files:[{driveId:raw}]}, options), false);
    assert.equal(readCachedNote(11, 42, options), null);
    assert.equal(putCachedNote(11, {id:42}, options), false);
    clearCachedNotes(11, options);
    assert.deepEqual([...storage.data], before);
  }
});

test("denied localStorage getters degrade safely without throwing", () => {
  const local = Object.getOwnPropertyDescriptor(globalThis,"localStorage");
  const win = Object.getOwnPropertyDescriptor(globalThis,"window");
  const denied = {configurable:true,get(){ throw new Error("Storage denied"); }};
  try {
    Object.defineProperty(globalThis,"localStorage",denied);
    Object.defineProperty(globalThis,"window",{configurable:true,value:Object.defineProperty({},"localStorage",denied)});
    for (const options of [undefined, {identityVersion:"uuid-v4"}]) {
      assert.deepEqual(readRecentResources(11, options), []);
      assert.equal(rememberResource({nodeId:resource,name:"New"}, 11, options)[0].nodeId,resource);
      assert.doesNotThrow(()=>clearRecentResources(11,options));
      assert.equal(readCachedNotes(11,options), null);
      assert.equal(putCachedNotes(11,{files:[{driveId:resource}]},options),false);
      assert.equal(readCachedNote(11,42,options), null);
      assert.equal(putCachedNote(11,{id:42},options),false);
      assert.doesNotThrow(()=>clearCachedNotes(11,options));
    }
  } finally {
    if (local) Object.defineProperty(globalThis,"localStorage",local); else delete globalThis.localStorage;
    if (win) Object.defineProperty(globalThis,"window",win); else delete globalThis.window;
  }
});

test("strict PDF positions purge old Drive-key metadata and preserve numeric note positions", async () => {
  const { savePdfPosition, readPdfPosition, clearPdfPosition } = await import("../src/utils/pdfPositionStore.js");
  const storage = new Storage([
    ["studykarle:pdfpos:11:drive:" + raw, JSON.stringify({ page: 2 })],
    ["studykarle:pdfpos:11:note:42", JSON.stringify({ page: 7 })],
    ["unrelated", "keep"]
  ]);
  const drive = { ...uuidOptions(storage), resourceType: "drive" };
  const note = { ...uuidOptions(storage), resourceType: "note" };
  assert.equal(readPdfPosition(11, raw, drive), null);
  assert.equal(readPdfPosition(11, 42, note), 7);
  assert.equal(savePdfPosition(11, resource, 3, drive), true);
  assert.equal(readPdfPosition(11, resource, drive), 3);
  assert.equal(readPdfPosition(12, resource, drive), null);
  assert.ok(!JSON.stringify([...storage.data]).includes(raw));
  assert.equal(storage.getItem("unrelated"), "keep");
  assert.equal(savePdfPosition(11, resource, 2, { ...drive, identityVersion: "invalid" }), false);
  clearPdfPosition(11, resource, { ...drive, identityVersion: "invalid" });
  assert.equal(readPdfPosition(11, resource, drive), 3);
});
test("strict auth return metadata rejects obsolete resource paths and retains ordinary application navigation", async () => {
  const { saveReturnTo, readReturnTo, clearReturnTo, authReturnQuery } = await import("../src/utils/sessionReturn.js");
  const storage = new Storage([["studykarle:returnTo", "/drive/file/" + raw]]);
  const options = uuidOptions(storage);
  assert.equal(readReturnTo(options), "");
  assert.equal(storage.getItem("studykarle:returnTo"), null);
  assert.equal(saveReturnTo("/resource/" + raw + "/notes", options), false);
  assert.equal(saveReturnTo("/access/guest?resource=" + raw, options), false);
  assert.equal(saveReturnTo("/drive/file/" + resource, options), true);
  assert.equal(readReturnTo(options), "/drive/file/" + resource);
  assert.equal(authReturnQuery("/explore/f/" + raw + "/year", options), "");
  assert.equal(saveReturnTo("/drive/file/" + raw, { ...options, identityVersion: "unknown" }), false);
  clearReturnTo({ ...options, identityVersion: "unknown" });
  assert.equal(readReturnTo(options), "/drive/file/" + resource);
});
