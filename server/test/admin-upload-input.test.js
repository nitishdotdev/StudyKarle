const test = require("node:test");
const assert = require("node:assert/strict");
const { parseFields, positiveId, checkPdf, safePdfFilename } = require("../src/utils/adminUploadInput");

test("admin upload metadata accepts exact form fields, numeric IDs and supported status", () => {
  assert.deepEqual(parseFields({ subjectId: "12", unitId: "5", title: " Notes ", description: "", status: "published" }, { single: true }),
    { subjectId: 12, unitId: 5, title: "Notes", description: "", status: "published" });
  assert.deepEqual(parseFields({ subjectId: 12, unitId: 5, uploadedBy: 8 }, { includeActor: true }),
    { subjectId: 12, unitId: 5, description: undefined, uploadedBy: 8 });
  assert.equal(positiveId("2147483647", "ID"), 2147483647);
});

test("admin metadata rejects wrong primitive types, missing fields and out-of-range IDs", () => {
  assert.throws(() => positiveId(null, "ID"), { statusCode: 400 });
  assert.throws(() => positiveId([1], "ID"), { statusCode: 400 });
  assert.throws(() => positiveId(0, "ID"), { statusCode: 400 });
  assert.throws(() => positiveId("2147483648", "ID"), { statusCode: 400 });
  assert.throws(() => parseFields({ subjectId: "3" }), { statusCode: 400 });
  assert.throws(() => parseFields({ subjectId: "3", unitId: "7", description: 1 }), { statusCode: 400 });
  assert.throws(() => parseFields({ subjectId: "3", unitId: "7", unknown: "" }), { statusCode: 400 });
});

test("PDF fixture checks verify bytes, MIME and size metadata", () => {
  const buffer = Buffer.from("%PDF-1.4 fixture");
  const file = { buffer, size: buffer.length, originalname: "Fixture.pdf", mimetype: "application/pdf" };
  assert.equal(checkPdf(file), file);
  assert.equal(safePdfFilename("Lecture Notes.PDF"), "Lecture Notes.pdf");
  assert.equal(safePdfFilename("  गणित Notes.pdf  "), "गणित Notes.pdf");
  assert.equal(safePdfFilename("a".repeat(200)).length, 184);
  assert.throws(() => checkPdf({ ...file, size: buffer.length + 1 }), { statusCode: 400 });
  assert.throws(() => checkPdf({ ...file, mimetype: "text/plain" }), { statusCode: 400 });
  assert.throws(() => checkPdf({ ...file, buffer: Buffer.from("plain"), size: 5 }), { statusCode: 400 });
});

test("admin upload services validate metadata and ownership before mocked storage", async () => {
  const path = require("node:path");
  const calls = [];
  function stub(relative, exports) {
    const id = require.resolve(path.join(__dirname, "../src", relative));
    require.cache[id] = { id, filename: id, loaded: true, exports };
  }
  stub("services/driveService.js", { async uploadFile() {
    calls.push("storage");
    return { driveFileId: "fixture-file", sizeBytes: 16 };
  } });
  stub("models/noteModel.js", { async create(input) {
    calls.push("note");
    return { id: 1, title: input.title, drive_file_id: input.driveFileId, size_bytes: 16 };
  } });
  stub("models/unitModel.js", { async findById(unitId) {
    calls.push("ownership");
    return unitId === 5 ? { subject_id: 12 } : null;
  } });
  const bulk = require("../src/services/adminNoteService");
  const single = require("../src/services/noteService");
  const buffer = Buffer.from("%PDF-1.4 fixture");
  const file = { buffer, size: buffer.length, originalname: "Fixture.pdf", mimetype: "application/pdf" };
  await assert.rejects(bulk.bulkUploadNotes([file], { subjectId: 12, uploadedBy: 8 }), { statusCode: 400 });
  assert.deepEqual(calls, []);
  await assert.rejects(single.uploadNote(file, { subjectId: 12, unitId: 9, title: "Fixture" }, 8), { statusCode: 400 });
  assert.deepEqual(calls, ["ownership"]);
  calls.length = 0;
  const accepted = await bulk.bulkUploadNotes([file], { subjectId: 12, unitId: 5, uploadedBy: 8 });
  assert.equal(accepted.success.length, 1);
  assert.deepEqual(calls, ["ownership", "storage", "note"]);
});
