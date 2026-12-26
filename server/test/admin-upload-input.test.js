const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { createAdminUploadAdmission } = require("../src/middleware/adminUploadAdmission");
const { MAX_UPLOAD_BYTES } = require("../src/config/constants");

function pdfFixture() {
  const header = "%PDF-1.4\n";
  const xref = "xref\n0 1\n0000000000 65535 f\n";
  return Buffer.from(header + xref + "trailer\n<< /Size 1 >>\nstartxref\n" + header.length + "\n%%EOF\n");
}
const { parseFields, positiveId, checkPdf, safePdfFilename, checkUploadBudget } = require("../src/utils/adminUploadInput");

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
  const buffer = pdfFixture();
  const file = { buffer, size: buffer.length, originalname: "Fixture.pdf", mimetype: "application/pdf" };
  assert.equal(checkPdf(file), file);
  assert.equal(safePdfFilename("Lecture Notes.PDF"), "Lecture Notes.pdf");
  assert.equal(safePdfFilename("  गणित Notes.pdf  "), "गणित Notes.pdf");
  assert.equal(safePdfFilename("a".repeat(200)).length, 184);
  assert.throws(() => checkPdf({ ...file, size: buffer.length + 1 }), { statusCode: 400 });
  assert.throws(() => checkPdf({ ...file, mimetype: "text/plain" }), { statusCode: 400 });
  assert.throws(() => checkPdf({ ...file, buffer: Buffer.from("plain"), size: 5 }), { statusCode: 400 });
  const incomplete = Buffer.from("%PDF-1.4\n");
  assert.throws(() => checkPdf({ ...file, buffer: incomplete, size: incomplete.length }), { statusCode: 400 });
  assert.equal(checkUploadBudget([file, file]), 2 * file.buffer.length);
  const chunk = { buffer: Buffer.alloc(1024 * 1024) };
  assert.throws(() => checkUploadBudget(Array(MAX_UPLOAD_BYTES / chunk.buffer.length + 1).fill(chunk)), { statusCode: 413 });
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
    return { driveFileId: "fixture-file", sizeBytes: pdfFixture().length };
  } });
  stub("models/noteModel.js", {});
  stub("models/adminUploadOperationModel.js", {
    async claim(id) { return { created: true, operation: { id, created_at: new Date() } }; },
    async rememberStorage() {},
    async commit(id, input) {
      calls.push("note");
      return { id: 1, title: input.title, drive_file_id: "fixture-file", size_bytes: 16 };
    },
  });
  stub("models/unitModel.js", { async findById(unitId) {
    calls.push("ownership");
    return unitId === 5 ? { subject_id: 12 } : null;
  } });
  const bulk = require("../src/services/adminNoteService");
  const single = require("../src/services/noteService");
  const buffer = pdfFixture();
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

test("upload admission bounds declared request length and concurrent slots", async () => {
  const guard = createAdminUploadAdmission({ maximumRequestBytes: 100, maximumConcurrent: 1 });
  function request(length) {
    const req = { headers: length === undefined ? {} : { "content-length": length } };
    const res = new EventEmitter();
    res.setHeader = () => {};
    let error;
    guard.admit(req, res, err => { error = err; });
    return { req, res, error };
  }
  assert.equal(request().error.statusCode, 411);
  assert.equal(request("101").error.statusCode, 413);
  const first = request("100");
  assert.equal(first.error, undefined);
  assert.equal(request("50").error.statusCode, 429);
  let finish;
  const service = guard.run(() => new Promise(resolve => { finish = resolve; }));
  const pending = service(first.req, first.res, () => {});
  await Promise.resolve();
  first.res.emit("close");
  assert.equal(request("50").error.statusCode, 429);
  finish();
  await pending;
  const next = request("50");
  assert.equal(next.error, undefined);
  next.res.emit("finish");
  const after = request("50");
  assert.equal(after.error, undefined);
  after.res.emit("close");
});

// Exercised in hosted CI with real Express/Multer on a synthetic loopback
// listener. No Student, Drive, payment or production backend is involved.
test("multipart upload admission handles parsing, rejected size and disconnect safely", { timeout: 10000 }, async (t) => {
  const http = require("node:http");
  const express = require("express");
  const multer = require("multer");
  const app = express();
  const guard = createAdminUploadAdmission({ maximumRequestBytes: 1024 });
  const parser = multer({ storage: multer.memoryStorage(), limits: { files: 1, fileSize: 128 } }).single("file");
  let enterSlow;
  let finishSlow;
  const entered = new Promise(resolve => { enterSlow = resolve; });
  const slow = new Promise(resolve => { finishSlow = resolve; });
  app.post("/fixture", guard.admit, parser, guard.run(async (req, res) => {
    checkPdf(req.file);
    if (req.query.mode === "failure") throw new Error("Synthetic service failure");
    if (req.query.mode === "slow") {
      enterSlow();
      await slow;
    }
    res.status(201).end();
  }));
  app.use((err, req, res, next) => res.status(err.statusCode || (err instanceof multer.MulterError ? 400 : 500)).end());
  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    finishSlow();
    server.closeAllConnections();
    return new Promise(resolve => server.close(resolve));
  });

  const boundary = "studykarle-fixture-boundary";
  function multipart(field = "file") {
    return Buffer.concat([
      Buffer.from("--" + boundary + "\r\nContent-Disposition: form-data; name=\"" + field + "\"; filename=\"Fixture.pdf\"\r\nContent-Type: application/pdf\r\n\r\n"),
      pdfFixture(),
      Buffer.from("\r\n--" + boundary + "--\r\n"),
    ]);
  }
  function send({ mode = "", body = multipart(), lengthKnown = true } = {}) {
    let req;
    const response = new Promise((resolve, reject) => {
      const headers = { "Content-Type": "multipart/form-data; boundary=" + boundary };
      if (lengthKnown) headers["Content-Length"] = body.length;
      else headers["Transfer-Encoding"] = "chunked";
      req = http.request({ host: "127.0.0.1", port: server.address().port,
        method: "POST", path: "/fixture" + (mode ? "?mode=" + mode : ""), headers }, res => {
        res.resume();
        res.on("end", () => resolve(res.statusCode));
      });
      req.on("error", reject);
      req.end(body);
    });
    return { req, response };
  }

  assert.equal(await send({ lengthKnown: false }).response, 411);
  assert.equal(await send({ body: Buffer.alloc(1025) }).response, 413);
  assert.equal(await send().response, 201);
  assert.equal(await send({ body: multipart("other") }).response, 400);
  assert.equal(await send({ mode: "failure" }).response, 500);
  assert.equal(await send().response, 201);
  const disconnected = send({ mode: "slow" });
  disconnected.response.catch(() => {});
  await entered;
  disconnected.req.destroy();
  assert.equal(await send().response, 429);
  finishSlow();
  // Wait for the admitted handler to release its processing slot after the
  // simulated dependency settles, not when the client disconnects.
  let retry = 429;
  for (let i = 0; i < 10 && retry === 429; i++) {
    await new Promise(resolve => setTimeout(resolve, 10));
    retry = await send().response;
  }
  assert.equal(retry, 201);
});

// Single bounded synthetic upload at the existing parser ceiling. The
// loopback client shares the test process, so the measurements include its
// small streaming buffer and are not a production Render memory guarantee.
test("measure bounded multipart allocation at the ordinary upload budget", { timeout: 20000 }, async t => {
  const http = require("node:http");
  const { once } = require("node:events");
  const express = require("express");
  const multer = require("multer");
  const app = express();
  const guard = createAdminUploadAdmission();
  const parser = multer({ storage: multer.memoryStorage(), limits: { files: 1, fileSize: MAX_UPLOAD_BYTES, fields: 5, fieldSize: 8192, parts: 7 } }).single("file");
  // Multer emits a size-limit event upon reaching its configured boundary;
  // measure the largest definitely accepted integer byte count.
  const fileSize = MAX_UPLOAD_BYTES - 1;
  const sample = () => {
    const m = process.memoryUsage();
    return { rss: m.rss, external: m.external, heapUsed: m.heapUsed };
  };
  const before = sample();
  const peak = { ...before };
  const capture = () => {
    const value = sample();
    for (const key of Object.keys(peak)) peak[key] = Math.max(peak[key], value[key]);
    return value;
  };
  let parsed;
  app.post("/measure", guard.admit, parser, guard.run(async (req, res) => {
    checkUploadBudget([req.file]);
    assert.equal(req.file.size, fileSize);
    parsed = capture();
    res.status(201).end();
  }));
  app.use((err, req, res, next) => res.status(err.statusCode || 400).end());
  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const sampler = setInterval(capture, 5);
  t.after(() => {
    clearInterval(sampler);
    server.closeAllConnections();
    return new Promise(resolve => server.close(resolve));
  });
  const boundary = "studykarle-measurement-fixture";
  const prefix = Buffer.from("--" + boundary + "\r\nContent-Disposition: form-data; name=\"file\"; filename=\"Synthetic.pdf\"\r\nContent-Type: application/pdf\r\n\r\n");
  const suffix = Buffer.from("\r\n--" + boundary + "--\r\n");
  const chunk = Buffer.alloc(64 * 1024);
  let req;
  const response = new Promise((resolve, reject) => {
    req = http.request({ host: "127.0.0.1", port: server.address().port, method: "POST",
      path: "/measure", headers: { "Content-Type": "multipart/form-data; boundary=" + boundary,
        "Content-Length": prefix.length + fileSize + suffix.length } }, res => {
      res.resume();
      res.on("end", () => resolve(res.statusCode));
    });
    req.on("error", reject);
    req.setTimeout(15000, () => req.destroy(new Error("Synthetic measurement timed out")));
  });
  try {
    if (!req.write(prefix)) await once(req, "drain");
    for (let left = fileSize; left > 0;) {
      const count = Math.min(left, chunk.length);
      if (!req.write(chunk.subarray(0, count))) await once(req, "drain");
      left -= count;
    }
    req.end(suffix);
    assert.equal(await response, 201);
    assert.ok(parsed);
    const after = capture();
    t.diagnostic("SYNTHETIC_UPLOAD_MEMORY " + JSON.stringify({ fileBytes: fileSize, before, parsed, peak, after }));
  } finally {
    clearInterval(sampler);
    req.destroy();
  }
});
