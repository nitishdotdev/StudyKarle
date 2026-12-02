const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { randomUUID } = require("node:crypto");

if (process.env.DATABASE_URL || !/^studykarle_course_test_[a-z0-9_]+$/i.test(process.env.DB_NAME || "")) {
  throw new Error("Run against a dedicated studykarle_course_test_ database");
}
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "protected_resource_test_secret";
process.env.GOOGLE_DRIVE_FOLDER_ID = "protected-test-root";
process.env.GUEST_SUBMIT_RATE_LIMIT_MAX = "500";

const db = require("../src/config/db");
const token = require("../src/services/tokenService");
const shares = require("../src/services/driveShareService");
const app = require("../src/app");
const thumbnailService = require("../src/services/thumbnailService");

const prefix = "protected-" + randomUUID();
const address = (purpose) => prefix + "-" + purpose + "@example.com";
const ROOT = "protected-test-root";
const year3Folder = prefix + "-year3";
const year3File = prefix + "-year3-file";
const referenceFolder = prefix + "-reference";
const referenceFile = prefix + "-reference-file";
let admin, student, listener, origin;

function cookie(user) {
  return "studykarle_token=" + token.signToken(user.id, user.token_version || 0);
}

async function request(path, { method = "GET", session, body } = {}) {
  const headers = {};
  if (session) headers.cookie = session;
  if (method !== "GET") {
    const csrfResponse = await fetch(origin + "/api/csrf-token");
    const csrf = (await csrfResponse.json()).data.csrfToken;
    headers.cookie = [headers.cookie, csrfResponse.headers.get("set-cookie").split(";")[0]].filter(Boolean).join("; ");
    headers["x-requested-with"] = "XMLHttpRequest";
    headers["x-csrf-token"] = csrf;
    headers["content-type"] = "application/json";
  }
  return fetch(origin + path, { method, headers, body: body && JSON.stringify(body) });
}

before(async () => {
  [admin] = await db("users").insert({ name: "Admin", email: address("admin"), role: "admin" }).returning("*");
  [student] = await db("users").insert({ name: "Student", email: address("student"), role: "student" }).returning("*");
  await db("drive_nodes").insert([
    { drive_id: year3Folder, parent_drive_id: ROOT, name: "Year 3", kind: "folder", mime_type: "application/vnd.google-apps.folder", depth: 1, path: "Year 3" },
    { drive_id: year3File, parent_drive_id: year3Folder, name: "Protected.pdf", kind: "file", mime_type: "application/pdf", depth: 2, path: "Year 3/Protected.pdf", size_bytes: 1200 },
    { drive_id: referenceFolder, parent_drive_id: ROOT, name: "Reference", kind: "folder", mime_type: "application/vnd.google-apps.folder", depth: 1, path: "Reference" },
    { drive_id: referenceFile, parent_drive_id: referenceFolder, name: "Guide.pdf", kind: "file", mime_type: "application/pdf", depth: 2, path: "Reference/Guide.pdf", size_bytes: 800 },
  ]);
  listener = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => listener.once("listening", resolve).once("error", reject));
  origin = "http://127.0.0.1:" + listener.address().port;
});

after(async () => {
  if (listener) await new Promise((resolve) => listener.close(resolve));
  try {
    await db("drive_shares").whereLike("drive_id", prefix + "%").del().catch(() => {});
    await db("users").whereLike("email", prefix + "%").del();
    await db("drive_nodes").whereLike("drive_id", prefix + "%").del();
  } finally {
    await db.destroy();
  }
});

test("public library responses expose only allowlisted fields, never storage links or ownership data", async () => {
  const response = await request("/api/public/library/nodes/" + year3Folder);
  assert.equal(response.status, 200);
  const { data } = await response.json();
  const allowed = ["nodeId", "name", "kind", "mimeType", "sizeBytes", "modifiedTime", "depth", "slug", "academicYear"];
  for (const file of data.files) assert.deepEqual(Object.keys(file).sort(), allowed.slice().sort());
  const serialized = JSON.stringify(data);
  for (const forbidden of ["webViewLink", "webContentLink", "downloadUrl", "owners", "permissions", "parents", "thumbnailLink"]) {
    assert.ok(!serialized.includes(forbidden), forbidden);
  }
});

test("identifier manipulation returns not found and never returns the wrong kind of node", async () => {
  assert.equal((await request("/api/public/library/files/" + year3Folder)).status, 404, "folder id on the file endpoint");
  assert.equal((await request("/api/public/library/nodes/" + year3File)).status, 404, "file id on the folder endpoint");
  assert.equal((await request("/api/public/library/files/does-not-exist")).status, 404);
  const wrongKind = await request("/api/drive/files/" + year3Folder + "/preview", { session: cookie(admin) });
  assert.notEqual(wrongKind.status, 200, "a folder id cannot be previewed as a file");
});

test("guest cards use the authorized student thumbnail image, never PDF bytes", async (t) => {
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jf2sAAAAASUVORK5CYII=", "base64");
  const getThumbnail = t.mock.method(thumbnailService, "getThumbnail", async (node) => {
    assert.equal(node.drive_id, year3File);
    return { mimeType: "image/png", bytes: png };
  });
  const anonymous = await request("/api/public/library/files/" + year3File + "/thumbnail");
  assert.equal(anonymous.status, 200);
  assert.equal(anonymous.headers.get("content-type"), "image/png");
  assert.equal(anonymous.headers.get("cache-control"), "no-store");
  assert.deepEqual(Buffer.from(await anonymous.arrayBuffer()), png);
  const authorized = await request("/api/drive/files/" + year3File + "/thumbnail", { session: cookie(admin) });
  assert.equal(authorized.status, 200);
  assert.deepEqual(Buffer.from(await authorized.arrayBuffer()), png);
  assert.equal(getThumbnail.mock.callCount(), 2);
  getThumbnail.mock.mockImplementation(async () => ({ mimeType: "image/png", bytes: Buffer.from("%PDF-1.7") }));
  const rejected = await request("/api/public/library/files/" + year3File + "/thumbnail");
  assert.equal(rejected.headers.get("content-type"), "image/svg+xml");
  assert.deepEqual(Buffer.from(await rejected.arrayBuffer()), thumbnailService.PLACEHOLDER_SVG);
  getThumbnail.mock.mockImplementation(async () => ({ mimeType: "image/svg+xml", bytes: Buffer.from("<svg><script/></svg>") }));
  const fallback = await request("/api/public/library/files/" + year3File + "/thumbnail");
  assert.deepEqual(Buffer.from(await fallback.arrayBuffer()), thumbnailService.PLACEHOLDER_SVG);
  assert.equal((await request("/api/public/library/files/" + year3Folder + "/thumbnail")).status, 404);
  const detachedId = prefix + "-detached-thumbnail";
  await db("drive_nodes").insert({ drive_id: detachedId, parent_drive_id: "outside-library", name: "Detached.pdf", kind: "file", mime_type: "application/pdf", depth: 1, path: "Detached.pdf" });
  const calls = getThumbnail.mock.callCount();
  assert.equal((await request("/api/public/library/files/" + detachedId + "/thumbnail")).status, 404);
  assert.equal(getThumbnail.mock.callCount(), calls);

  assert.equal((await request("/api/drive/files/" + year3File + "/thumbnail")).status, 401);
  assert.equal((await request("/api/drive/files/" + year3File + "/preview")).status, 401);
  assert.equal((await request("/api/drive/files/" + year3File + "/download")).status, 401);
});

test("protected academic files cannot be shared publicly while unprotected reference files can", async () => {
  const forbidden = await request("/api/drive/files/" + year3File + "/share", {
    method: "POST", session: cookie(admin), body: { permission: "preview" },
  });
  assert.equal(forbidden.status, 403);

  const protectedShare = await shares.createShare({ driveId: year3File, createdBy: admin.id, permission: "preview", expiresInDays: 1 });
  const denied = await request("/api/drive/shares/" + protectedShare.token);
  assert.equal(denied.status, 404, "protected share metadata is hidden");

  const referenceShare = await shares.createShare({ driveId: referenceFile, createdBy: admin.id, permission: "preview", expiresInDays: 1 });
  const metadata = await request("/api/drive/shares/" + referenceShare.token);
  assert.equal(metadata.status, 200);
  assert.equal((await request("/api/drive/shares/" + referenceShare.token + "/download")).status, 403, "public share links never download");
});


test("guest and student listings preserve identical Drive positions and reflect mirror changes", async () => {
  const ordered = [
    { drive_id: prefix + "-ordered-folder-z", name: "Z folder", kind: "folder", position: 0 },
    { drive_id: prefix + "-ordered-folder-a", name: "A folder", kind: "folder", position: 1 },
    { drive_id: prefix + "-ordered-file-z", name: "Z notes.pdf", kind: "file", position: 2 },
    { drive_id: prefix + "-ordered-file-a", name: "A notes.pdf", kind: "file", position: 3 },
  ];
  await db("drive_nodes").insert(ordered.map((row) => ({ ...row, parent_drive_id: year3Folder,
    mime_type: row.kind === "folder" ? "application/vnd.google-apps.folder" : "application/pdf", depth: 2,
    path: "Year 3/" + row.name })));
  const project = (data) => [data.folders, data.files].map((items) => items.map(({ nodeId, name, kind, mimeType, sizeBytes }) => ({ nodeId, name, kind, mimeType, sizeBytes })));
  async function compare() {
    const guest = await request("/api/public/library/nodes/" + year3Folder);
    const signedIn = await request("/api/drive/nodes/" + year3Folder, { session: cookie(student) });
    assert.equal(guest.status, 200);
    assert.equal(guest.headers.get("cache-control"), "no-store");
    assert.equal(signedIn.status, 200);
    const { data } = await guest.json();
    assert.deepEqual(project(data), project((await signedIn.json()).data));
    return data;
  }
  const before = await compare();
  assert.deepEqual(before.folders.map((item) => item.name), ["Z folder", "A folder"]);
  assert.deepEqual(before.files.filter((item) => item.nodeId.includes("-ordered-file-")).map((item) => item.name), ["Z notes.pdf", "A notes.pdf"]);
  await db("drive_nodes").where({ drive_id: ordered[2].drive_id }).update({ name: "Renamed notes.pdf", position: 4 });
  await db("drive_nodes").where({ drive_id: ordered[3].drive_id }).del();
  const after = await compare();
  assert.ok(after.files.some((item) => item.name === "Renamed notes.pdf"));
  assert.ok(!after.files.some((item) => item.nodeId === ordered[3].drive_id));
});
