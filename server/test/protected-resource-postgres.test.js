const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { createHash, randomUUID } = require("node:crypto");

if (process.env.DATABASE_URL || !/^studykarle_course_test_[a-z0-9_]+$/i.test(process.env.DB_NAME || "")) {
  throw new Error("Run against a dedicated studykarle_course_test_ database");
}
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "protected_resource_test_secret";
process.env.GOOGLE_DRIVE_FOLDER_ID = "protected-test-root";
process.env.GUEST_SUBMIT_RATE_LIMIT_MAX = "500";

const prefix = "protected-" + randomUUID();
const heldFile = prefix + "-review-hold";
const holdFolder = prefix + "-review-folder";
process.env.ACADEMIC_REVIEW_HOLD_IDS = heldFile;
process.env.PAYMENT_UPI_ID = "test@upi";
process.env.PAYMENT_PAYEE_NAME = "Fixture";
process.env.PAYMENT_ACCESS_ENDS_AT = "2099-12-31T18:30:00.000Z";
const cdnFile = prefix + "-approved-public-cover";
const cdnParent = prefix + "-reference";
const cdnModified = "2026-12-16T12:00:00.000Z";
const cdnAssets = {
  160: { version: "v123", sizeBytes: 32000, sha256: "a".repeat(64) },
  320: { version: "v124", sizeBytes: 80000, sha256: "b".repeat(64) },
};
const receipt = (nodeId, parentId, sizeBytes) => ({
  nodeId, parentId, sizeBytes, mimeType: "application/pdf", modifiedTime: cdnModified,
  approval: "explicit-public-first-page", assets: cdnAssets,
});
process.env.PUBLIC_THUMBNAIL_CDN_ENABLED = "true";
process.env.PUBLIC_THUMBNAIL_CLOUD_NAME = "synthetic-only";
process.env.PUBLIC_THUMBNAIL_ASSET_MANIFEST = JSON.stringify([
  receipt(cdnFile, cdnParent, 1234),
  receipt(prefix + "-year3-file", prefix + "-year3", 1200),
  receipt(heldFile, holdFolder, 1200),
]);

const privateFixture = require("./private-thumbnail-fixture");
const enrolled = prefix + "-enrolled-thumbnail";
const privateReceipt = privateFixture.fixture(enrolled, prefix + "-year3", cdnModified);
process.env.PRIVATE_THUMBNAIL_DRIVE_ENABLED = "true";
process.env.PRIVATE_THUMBNAIL_DRIVE_FOLDER_ID = privateFixture.folder;
process.env.PRIVATE_THUMBNAIL_ASSET_MANIFEST = JSON.stringify([privateReceipt]);

const ownerFile = prefix + "-owner-notes";
const ownerNotesFolder = prefix + "-owner-notes-folder";
const ownerSubjectFolder = prefix + "-owner-subject";
const ownerUnitFolder = prefix + "-owner-unit";
const ownerPath = "Year 3/Notes/Mechanics/Unit 5/Owner note.pdf";
const ownerPublicId = randomUUID();
const ownerFingerprint = createHash("sha256").update([ownerFile, ownerUnitFolder, "1234", cdnModified, ownerPath].join("\x1f")).digest("hex");
process.env.PUBLIC_PDF_THUMBNAILS_ENABLED = "true";
process.env.PUBLIC_GUEST_PDF_OWNER_ENROLLMENT = JSON.stringify([{resourceId:ownerPublicId,fingerprint:ownerFingerprint,approval:"owner-attested-current-catalog-2026-12-29"}]);
const db = require("../src/config/db");
const token = require("../src/services/tokenService");
const shares = require("../src/services/driveShareService");
const app = require("../src/app");
const resourceIds = require("../src/models/driveResourceIdModel");
const thumbnailService = require("../src/services/thumbnailService");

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

async function appId(storageId) {
  await resourceIds.ensure([storageId]);
  return (await resourceIds.publicIds([storageId])).get(storageId);
}
async function request(path, { method = "GET", session, body, extraHeaders, rawPath = false } = {}) {
  // Test data is intentionally seeded through SQL rather than mirror sync.
  // Reconcile those fixture mappings before calling the new HTTP interfaces.
  await resourceIds.ensure([ROOT]);
  await resourceIds.reconcileMirror();
  if (!rawPath) {
    const match = path.match(/^(\/api\/(?:public\/library|drive)\/(?:nodes|files)\/|\/seo\/(?:resource|folder)\/)([^/?]+)(.*)$/);
    if (match) {
      const known = await resourceIds.publicIds([match[2]]);
      if (known.has(match[2])) path = match[1] + known.get(match[2]) + match[3];
    }
    if (body && typeof body.driveId === "string") {
      const known = await resourceIds.publicIds([body.driveId]);
      if (known.has(body.driveId)) body = { ...body, driveId: known.get(body.driveId) };
    }
  }
  const headers = { ...extraHeaders };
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
    { drive_id: enrolled, parent_drive_id: year3Folder, name: "Enrolled.pdf", kind: "file", mime_type: "application/pdf", depth: 2, path: "Year 3/Enrolled.pdf", size_bytes: 1200, modified_time: cdnModified },
    { drive_id: year3File, parent_drive_id: year3Folder, name: "Protected.pdf", kind: "file", mime_type: "application/pdf", depth: 2, path: "Year 3/Protected.pdf", size_bytes: 1200, modified_time: cdnModified },
    { drive_id: holdFolder, parent_drive_id: ROOT, name: "Semester 3", kind: "folder", mime_type: "application/vnd.google-apps.folder", depth: 1, path: "Semester 3" },
    { drive_id: heldFile, parent_drive_id: holdFolder, name: "Private Review Fixture.pdf", kind: "file", mime_type: "application/pdf", depth: 2, path: "Semester 3/Private Review Fixture.pdf", size_bytes: 1200, modified_time: cdnModified },
    { drive_id: referenceFolder, parent_drive_id: ROOT, name: "Reference", kind: "folder", mime_type: "application/vnd.google-apps.folder", depth: 1, path: "Reference" },
    { drive_id: cdnFile, parent_drive_id: cdnParent, name: "Synthetic first-party practice.pdf", kind: "file", mime_type: "application/pdf", depth: 2, path: "Reference/Synthetic first-party practice.pdf", size_bytes: 1234, modified_time: cdnModified },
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
  const allowed = ["nodeId", "name", "kind", "mimeType", "sizeBytes", "modifiedTime", "depth", "slug", "academicYear", "hasCdnThumbnail"];
  for (const file of data.files) {
    assert.deepEqual(Object.keys(file).sort(), allowed.slice().sort());
    assert.equal(file.hasCdnThumbnail, false);
  }
  const serialized = JSON.stringify(data);
  assert.ok(!serialized.includes(year3File));
  assert.ok(!serialized.includes(year3Folder));
  assert.equal((await request("/api/public/library/nodes/" + year3Folder, { rawPath: true })).status, 404);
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

test("explicit owner-approved page-one raster works for guest, not full PDF or raw ID", async(t)=>{
  await db("drive_nodes").insert([
    { drive_id: ownerNotesFolder, parent_drive_id: year3Folder, name:"Notes",kind:"folder",mime_type:"application/vnd.google-apps.folder",depth:2,path:"Year 3/Notes" },
    { drive_id: ownerSubjectFolder, parent_drive_id: ownerNotesFolder, name:"Mechanics",kind:"folder",mime_type:"application/vnd.google-apps.folder",depth:3,path:"Year 3/Notes/Mechanics" },
    { drive_id: ownerUnitFolder, parent_drive_id: ownerSubjectFolder, name:"Unit 5",kind:"folder",mime_type:"application/vnd.google-apps.folder",depth:4,path:"Year 3/Notes/Mechanics/Unit 5" },
    { drive_id: ownerFile, parent_drive_id: ownerUnitFolder, name:"Owner note.pdf",kind:"file",mime_type:"application/pdf",depth:5,path:ownerPath,size_bytes:1234,modified_time:cdnModified },
  ]);
  t.after(async()=>{await db("drive_nodes").whereIn("drive_id",[ownerFile,ownerUnitFolder,ownerSubjectFolder,ownerNotesFolder]).del();await db("drive_resource_ids").whereIn("storage_id",[ownerFile,ownerUnitFolder,ownerSubjectFolder,ownerNotesFolder]).del();});
  await db("drive_resource_ids").insert({storage_id:ownerFile,resource_id:ownerPublicId});
  const service=require("../src/services/guestThumbnailProvider");
  const raster=privateFixture.bytes[160];
  const provider=t.mock.method(service,"getOwnerPageThumbnail",async(id,options)=>{
    assert.equal(id,ownerFile);assert.equal(options.expectedParentId,ownerUnitFolder);
    assert.equal(options.expectedSizeBytes,1234);assert.equal(options.expectedModifiedTime,cdnModified);
    return {mimeType:"image/webp",bytes:raster};
  });
  const meta=(await (await request("/api/public/library/files/"+ownerPublicId)).json()).data.node;
  assert.equal(meta.hasGuestThumbnail,true);
  assert.ok(!JSON.stringify(meta).includes(ownerFingerprint));
  assert.ok(!JSON.stringify(meta).includes(ownerFile));
  const rasterStore = require("../src/models/driveThumbnailModel");
  t.after(() => db("drive_thumbnails").where({drive_id:ownerFile}).del());
  await rasterStore.storePage(ownerFile, cdnModified, raster);
  await rasterStore.storePage(ownerFile, "2020-01-01T00:00:00Z", Buffer.from("stale"));
  assert.deepEqual((await rasterStore.currentRaster(ownerFile, cdnModified)).bytes, raster);
  assert.equal(await rasterStore.currentRaster(ownerFile, "2020-01-01T00:00:00Z"), undefined);
  const view = require("../src/services/applicationResourceView");
  const row = await db("drive_nodes").where({drive_id:ownerFile}).first();
  const model = { publicIds: async () => new Map([[ownerFile,ownerPublicId],[ownerUnitFolder,randomUUID()]]) };
  for (const canPreview of [false, true]) {
    const file = { nodeId:ownerFile, parentNodeId:ownerUnitFolder, name:row.name, kind:row.kind,
      mimeType:row.mime_type, modifiedTime:row.modified_time, sizeBytes:row.size_bytes, path:row.path, canPreview };
    const listing = await view.listing({files:[file]}, model);
    const saved = await view.savedFiles([{...row,driveId:ownerFile,canPreview}], model);
    const search = await view.searchHits([{...file,source:"drive",parentDriveId:ownerUnitFolder}],model);
    for (const item of [listing.files[0], saved[0], search[0]]) {
      assert.equal(item.hasGuestThumbnail,true);
      assert.equal(item.canPreview,canPreview);
      assert.ok(!JSON.stringify(item).includes(ownerFingerprint));
    }
  }
  const guest=await request("/api/public/library/files/"+ownerPublicId+"/thumbnail");
  assert.equal(guest.status,200);assert.match(guest.headers.get("content-type"),/^image\/webp/);
  assert.equal(guest.headers.get("cache-control"),"no-store");
  assert.deepEqual(Buffer.from(await guest.arrayBuffer()),raster);
  assert.equal(provider.mock.callCount(),1);
  for(const action of ["/preview","/download"]) assert.equal((await request("/api/drive/files/"+ownerPublicId+action)).status,401);
  assert.equal((await request("/api/drive/files/"+ownerPublicId+"/preview",{session:cookie(student)})).status,402);
  assert.equal((await request("/api/public/library/files/"+ownerFile+"/thumbnail",{rawPath:true})).status,404);
  await db("drive_nodes").where({drive_id:ownerFile}).update({modified_time:"2026-12-17T12:00:00.000Z"});
  try {
    const stale=await request("/api/public/library/files/"+ownerPublicId+"/thumbnail");
    assert.equal(stale.status,200);assert.deepEqual(Buffer.from(await stale.arrayBuffer()),thumbnailService.PLACEHOLDER_SVG);
    assert.equal(provider.mock.callCount(),1,"No stale authorization or renderer call");
  } finally {await db("drive_nodes").where({drive_id:ownerFile}).update({modified_time:cdnModified});}
});

test("guest cards make zero thumbnail storage calls while authorized artwork remains unchanged", async (t) => {
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jf2sAAAAASUVORK5CYII=", "base64");
  const getThumbnail = t.mock.method(thumbnailService, "getThumbnail", async (node) => {
    assert.equal(node.drive_id, year3File);
    return { mimeType: "image/png", bytes: png };
  });
  const anonymous = await request("/api/public/library/files/" + year3File + "/thumbnail");
  assert.equal(anonymous.status, 200);
  assert.equal(anonymous.headers.get("content-type"), "image/svg+xml");
  assert.equal(anonymous.headers.get("referrer-policy"), "no-referrer");
  assert.equal(anonymous.headers.get("cache-control"), "no-store");
  assert.deepEqual(Buffer.from(await anonymous.arrayBuffer()), thumbnailService.PLACEHOLDER_SVG);
  assert.equal(getThumbnail.mock.callCount(), 0);
  const authorized = await request("/api/drive/files/" + year3File + "/thumbnail", { session: cookie(admin) });
  assert.equal(authorized.status, 200);
  assert.deepEqual(Buffer.from(await authorized.arrayBuffer()), png);
  assert.equal(getThumbnail.mock.callCount(), 1);
  const again = await request("/api/public/library/files/" + year3File + "/thumbnail");
  assert.deepEqual(Buffer.from(await again.arrayBuffer()), thumbnailService.PLACEHOLDER_SVG);
  assert.equal(getThumbnail.mock.callCount(), 1);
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

test("opt-in shared catalog thumbnails reuse the signed-in service without granting PDF access", async (t) => {
  const flag = process.env.PUBLIC_SHARED_PDF_THUMBNAILS_ENABLED;
  process.env.PUBLIC_SHARED_PDF_THUMBNAILS_ENABLED = "true";
  t.after(() => { if (flag === undefined) delete process.env.PUBLIC_SHARED_PDF_THUMBNAILS_ENABLED; else process.env.PUBLIC_SHARED_PDF_THUMBNAILS_ENABLED = flag; });
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jf2sAAAAASUVORK5CYII=", "base64");
  const revision = new Date("2026-11-09T12:00:00.000Z");
  await db("drive_nodes").where({drive_id:year3File}).update({modified_time:revision});
  const model = require("../src/models/driveThumbnailModel");
  const read = t.mock.method(model, "findByDriveId", async (id) => {
    assert.equal(id, year3File);
    return {mime_type:"image/png", bytes:png, source_modified_time:revision};
  });
  const id = await appId(year3File);
  const endpoint = "/api/public/library/files/"+id+"/thumbnail";
  const guest = await request(endpoint);
  assert.equal(guest.status,200);
  assert.match(guest.headers.get("content-type"),/^image\/png/);
  assert.deepEqual(Buffer.from(await guest.arrayBuffer()),png);
  const signed = await request("/api/drive/files/"+id+"/thumbnail",{session:cookie(admin)});
  assert.deepEqual(Buffer.from(await signed.arrayBuffer()),png);
  assert.equal(read.mock.callCount(),1,"Guest and authorized reads share ordinary cached pixels");
  assert.equal((await request(endpoint+"?source=2020-01-01T00:00:00.000Z")).headers.get("content-type"),"image/svg+xml");
  for (const action of ["preview","download"]) assert.equal((await request("/api/drive/files/"+id+"/"+action)).status,401);
  assert.equal((await request("/api/drive/files/"+id+"/preview",{session:cookie(student)})).status,402);
  assert.equal((await request("/api/public/library/files/"+await appId(heldFile)+"/thumbnail")).status,404);
});

test("eligible exact-version thumbnails redirect only to the two pre-generated WebPs", async (t) => {
  const getThumbnail = t.mock.method(thumbnailService, "getThumbnail", () => {
    throw new Error("Guest images cannot retrieve stored bytes");
  });
  const endpoint = "/api/public/library/files/" + await appId(cdnFile) + "/thumbnail";
  const assetRoot = "https://res.cloudinary.com/synthetic-only/image/upload/";
  const node = (await (await request("/api/public/library/files/" + cdnFile)).json()).data.node;
  assert.equal(node.hasCdnThumbnail, true);
  assert.doesNotMatch(JSON.stringify(node), /cloudinary|asset|sha256/i);
  for (const width of [160, 320]) {
    // Follow no redirects during tests: no provider or Drive request is made.
    const res = await fetch(origin + endpoint + "?source=" + encodeURIComponent(cdnModified) + "&width=" + width,
      { redirect: "manual" });
    assert.equal(res.status, 302);
    assert.equal(res.headers.get("location"), assetRoot + cdnAssets[width].version +
      "/studykarle/public-thumbnails/" + cdnAssets[width].sha256 + "-" + width + ".webp");
    assert.equal(res.headers.get("referrer-policy"), "no-referrer");
    assert.equal(res.headers.get("cache-control"), "no-store");
  }
  for (const path of [
    endpoint + "?width=640",
    endpoint + "?source=2025-12-16T12:00:00.000Z",
    "/api/public/library/files/" + await appId(year3File) + "/thumbnail",
  ]) {
    const res = await fetch(origin + path, { redirect: "manual" });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-type"), "image/svg+xml");
  }
  assert.equal((await request("/api/public/library/files/" + heldFile + "/thumbnail")).status, 404);
  await db("drive_nodes").where({ drive_id: cdnFile }).update({ modified_time: new Date("2026-12-16T12:01:00.000Z") });
  const stale = await fetch(origin + endpoint, { redirect: "manual" });
  assert.equal(stale.status, 200);
  assert.equal(stale.headers.get("content-type"), "image/svg+xml");
  assert.equal(getThumbnail.mock.callCount(), 0);
  const html = await request("/seo/resource/" + cdnFile + "/synthetic-first-party-practice-pdf");
  assert.equal(html.status, 200);
  assert.match(html.headers.get("content-security-policy"), /img-src [^;]*https:\/\/res\.cloudinary\.com/);
});

test("two authorized reads share bytes while a warm cache cannot bypass the fresh material gate", async (t) => {
  const model = require("../src/models/driveThumbnailModel");
  const bytes = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jf2sAAAAASUVORK5CYII=", "base64");
  const revision = new Date("2026-11-01T00:00:00.123Z");
  await db("drive_nodes").where({ drive_id: year3File }).update({ modified_time: revision });
  const read = t.mock.method(model, "findByDriveId", async () => ({
    mime_type: "image/png", bytes, source_modified_time: revision,
  }));
  const path = "/api/drive/files/" + year3File + "/thumbnail";
  const signedAdmin = { session: cookie(admin) };
  const authorized = await Promise.all([request(path, signedAdmin), request(path, signedAdmin)]);
  for (const response of authorized) {
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
  }
  assert.equal(read.mock.callCount(), 1);
  const denied = await request(path, { session: cookie(student) });
  assert.deepEqual(Buffer.from(await denied.arrayBuffer()), thumbnailService.PLACEHOLDER_SVG);
  assert.equal((await request(path)).status, 401);
  assert.equal(read.mock.callCount(), 1);
  // Same previously authorized account and cookie; the role lookup is fresh.
  await db("users").where({ id: admin.id }).update({ role: "student" });
  try {
    const revoked = await request(path, signedAdmin);
    assert.deepEqual(Buffer.from(await revoked.arrayBuffer()), thumbnailService.PLACEHOLDER_SVG);
    assert.equal(read.mock.callCount(), 1);
  } finally {
    await db("users").where({ id: admin.id }).update({ role: "admin" });
  }
  await db("drive_nodes").where({ drive_id: year3File }).update({ modified_time: new Date(revision.getTime() + 1) });
  read.mock.mockImplementation(async () => ({
    mime_type: "image/png", bytes, source_modified_time: new Date(revision.getTime() + 1),
  }));
  assert.deepEqual(Buffer.from(await (await request(path, signedAdmin)).arrayBuffer()), bytes);
  assert.equal(read.mock.callCount(), 2);
});

test("enrolled protected thumbnail serves both variants without Neon binaries and checks access even when warm", async (t) => {
  const model = require("../src/models/driveThumbnailModel");
  const driveService = require("../src/services/driveService");
  const fixture = privateFixture.provider(privateReceipt);
  t.mock.method(driveService, "getDriveClient", fixture.getDriveClient);
  const select = t.mock.method(model, "findByDriveId", async () => null);
  const upsert = t.mock.method(model, "upsert", async () => {});
  const path = "/api/drive/files/" + enrolled + "/thumbnail";
  for (const width of [160, 320]) {
    for (const response of await Promise.all([0, 1].map(() => request(path + "?width=" + width, { session: cookie(admin) })))) {
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("content-type"), "image/webp");
      assert.equal(response.headers.get("cache-control"), "private, no-store");
      assert.equal(response.headers.get("location"), null);
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), privateFixture.bytes[width]);
    }
  }
  assert.equal(fixture.reads.length, 2);
  assert.deepEqual(Buffer.from(await (await request(path, { session: cookie(admin) })).arrayBuffer()),
    privateFixture.bytes[320]);
  assert.equal(fixture.reads.length, 2);
  fixture.setMode("stale");
  assert.deepEqual(Buffer.from(await (await request(path, { session: cookie(admin) })).arrayBuffer()),
    thumbnailService.PLACEHOLDER_SVG);
  fixture.setMode("ok");
  assert.equal(fixture.reads.length, 2);
  assert.equal((await request(path)).status, 401);
  const signedStudent = { session: cookie(student) };
  assert.deepEqual(Buffer.from(await (await request(path, signedStudent)).arrayBuffer()), thumbnailService.PLACEHOLDER_SVG);
  const access = require("../src/models/semesterAccessModel");
  const [payment] = await db("payment_requests").insert({
    user_id: student.id, amount_rupees: 9, payment_reference: "SK-" + prefix.slice(10, 22),
    status: "approved", source_course_slug: "fixture-course",
  }).returning("id");
  try {
    const pass = await access.upsertForUser(student.id, {
      payment_request_id: payment.id, ends_at: new Date(Date.now() + 3600000),
    });
    assert.deepEqual(Buffer.from(await (await request(path, signedStudent)).arrayBuffer()), privateFixture.bytes[320]);
    await access.setRevoked(pass.id, true, admin.id);
    assert.deepEqual(Buffer.from(await (await request(path, signedStudent)).arrayBuffer()), thumbnailService.PLACEHOLDER_SVG);
  } finally {
    await db("semester_access").where({ user_id: student.id }).del();
    await db("payment_requests").where({ id: payment.id }).del();
  }
  await db("users").where({ id: admin.id }).update({ role: "student" });
  try {
    assert.deepEqual(Buffer.from(await (await request(path, { session: cookie(admin) })).arrayBuffer()), thumbnailService.PLACEHOLDER_SVG);
  } finally {
    await db("users").where({ id: admin.id }).update({ role: "admin" });
  }
  assert.deepEqual(Buffer.from(await (await request("/api/public/library/files/" + enrolled + "/thumbnail")).arrayBuffer()),
    thumbnailService.PLACEHOLDER_SVG);
  assert.equal(fixture.reads.length, 3, "stale result evicted before authorized refill");
  assert.equal(select.mock.callCount(), 0);
  assert.equal(upsert.mock.callCount(), 0);
});

test("private list hints require authorization and a current receipt without legacy fallback", async (t) => {
  const saved = require("../src/models/savedFileModel");
  const model = require("../src/models/driveThumbnailModel");
  const driveService = require("../src/services/driveService");
  const fixture = privateFixture.provider(privateReceipt);
  t.mock.method(driveService, "getDriveClient", fixture.getDriveClient);
  const read = t.mock.method(model, "findByDriveId", async () => null);
  const write = t.mock.method(model, "upsert", async () => {});
  const owner = { session: cookie(admin) };
  const unpaid = { session: cookie(student) };
  await saved.create(admin.id, enrolled);
  await saved.create(student.id, enrolled);
  async function hint(path, key, auth) {
    const enrolledApplicationId = await appId(enrolled);
    const response = await request(path, auth);
    assert.equal(response.status, 200);
    const envelope = await response.json();
    const row = (Array.isArray(envelope.data) ? envelope.data : envelope.data?.[key]).find(
      (item) => item.nodeId === enrolledApplicationId || item.driveId === enrolledApplicationId);
    assert.ok(row);
    assert.equal(JSON.stringify(row).includes(privateReceipt.assets[160].driveId), false);
    return row.hasPrivateThumbnail;
  }
  const search = "/api/search?q=Enrolled";
  const thumb = (id) => "/api/drive/files/" + id + "/thumbnail?width=160&source=private";
  try {
    assert.equal(await hint(search, "items", owner), false);
    assert.equal((await request(thumb(enrolled), owner)).headers.get("content-type"), "image/svg+xml");
    process.env.PRIVATE_LIST_THUMBNAILS_ENABLED = "true";
    assert.equal(await hint(search, "items", owner), true);
    assert.equal(await hint(search, "items", unpaid), false);
    assert.equal(await hint("/api/saved", "files", owner), true);
    assert.equal(await hint("/api/saved", "files", unpaid), false);
    assert.equal((await request(thumb(enrolled))).status, 401);
    assert.equal((await request(thumb(enrolled), owner)).headers.get("content-type"), "image/webp");
    assert.equal((await request(thumb(year3File), owner)).headers.get("content-type"), "image/svg+xml");
    await db("drive_nodes").where({ drive_id: enrolled }).update({ modified_time: new Date(Date.parse(cdnModified) + 1) });
    assert.equal(await hint(search, "items", owner), false);
    assert.equal(await hint("/api/saved", "files", owner), false);
    assert.equal((await request(thumb(enrolled), owner)).headers.get("content-type"), "image/svg+xml");
    assert.equal(read.mock.callCount(), 0);
    assert.equal(write.mock.callCount(), 0);
  } finally {
    delete process.env.PRIVATE_LIST_THUMBNAILS_ENABLED;
    await db("drive_nodes").where({ drive_id: enrolled }).update({ modified_time: new Date(cdnModified) });
  }
});

test("document preview remains available while two authorized thumbnail media reads are held", async (t) => {
  const { PassThrough, Readable } = require("node:stream");
  const { google } = require("googleapis");
  const driveService = require("../src/services/driveService");
  const provider = privateFixture.provider(privateReceipt);
  const fake = provider.getDriveClient();
  const get = fake.files.get;
  const txt = Buffer.from("Name,Value\nPractice,2\n");
  const previewId = prefix + "-thumb-concurrency-csv";
  await db("drive_nodes").insert({ drive_id: previewId, parent_drive_id: year3Folder,
    name: "Concurrency.csv", kind: "file", mime_type: "text/csv", depth: 2,
    path: "Year 3/Concurrency.csv", size_bytes: txt.length });
  const held = new Map();
  let mediaStarted;
  const both = new Promise(resolve => { mediaStarted = resolve; });
  fake.files.get = async (options, config) => {
    if (options.fileId === previewId && options.alt === "media") return { data: Readable.from([txt]) };
    if (options.alt === "media") {
      const source = new PassThrough();
      held.set(options.fileId, source);
      if (held.size === 2) mediaStarted();
      return { data: source };
    }
    return get(options, config);
  };
  // The existing document method creates its own Drive client. Mock that
  // client factory, not the preview read or its admission counter.
  t.mock.method(google, "drive", () => fake);
  t.mock.method(driveService, "getDriveClient", () => fake);
  const owner = { session: cookie(admin) };
  // Previous test populated cache; flip ACL to evict both receipts first.
  provider.setMode("shared");
  const path = "/api/drive/files/" + enrolled + "/thumbnail?width=";
  for (const width of [160, 320]) {
    assert.deepEqual(Buffer.from(await (await request(path + width, owner)).arrayBuffer()), thumbnailService.PLACEHOLDER_SVG);
  }
  provider.setMode("ok");
  const thumbnails = [160, 320].map(width => request(path + width, owner));
  const signal = AbortSignal.timeout(2500);
  const timedOut = () => { throw new Error("Both private media reads did not enter the isolated thumbnail lane"); };
  try {
    await Promise.race([both, new Promise((resolve, reject) => signal.addEventListener("abort", () => {
      try { timedOut(); } catch (error) { reject(error); }
    }, { once: true }))]);
    const preview = await request("/api/drive/files/" + previewId + "/preview", owner);
    assert.equal(preview.status, 200);
    assert.deepEqual(Buffer.from(await preview.arrayBuffer()), txt);
    assert.equal(held.size, 2);
  } finally {
    for (const width of [160, 320]) held.get(privateReceipt.assets[width].driveId)?.end(privateFixture.bytes[width]);
    const results = await Promise.all(thumbnails);
    for (const response of results) assert.equal(response.headers.get("content-type"), "image/webp");
  }
});

test("thumbnail storage reuse expires and obeys byte, entry and single-image ceilings", async (t) => {
  const model = require("../src/models/driveThumbnailModel");
  const sourceTime = new Date("2026-11-01T01:00:00.124Z");
  let clock = Date.now();
  t.mock.method(Date, "now", () => clock);
  const seen = new Map();
  const read = t.mock.method(model, "findByDriveId", async id => {
    seen.set(id, (seen.get(id) || 0) + 1);
    const size = id.endsWith("-oversize") ? 512 * 1024 + 1 : id.includes("-budget-") ? 512 * 1024 : 64;
    return { mime_type: "image/png", bytes: Buffer.alloc(size), source_modified_time: sourceTime };
  });
  const node = key => ({ drive_id: prefix + "-cache-" + key, modified_time: sourceTime });
  const get = key => thumbnailService.getThumbnail(node(key));
  await get("expiry"); await get("expiry");
  assert.equal(seen.get(node("expiry").drive_id), 1);
  clock += 30_001;
  await get("expiry");
  assert.equal(seen.get(node("expiry").drive_id), 2);
  await get("oversize"); await get("oversize");
  assert.equal(seen.get(node("oversize").drive_id), 2);
  for (let i = 0; i < 6; i++) await get("budget-" + i);
  await get("budget-0");
  assert.equal(seen.get(node("budget-0").drive_id), 2, "byte cap evicts the oldest 512 KiB entry");
  for (let i = 0; i < 33; i++) await get("entry-" + i);
  await get("entry-0");
  assert.equal(seen.get(node("entry-0").drive_id), 2, "entry cap evicts the oldest small image");
  const before = read.mock.callCount();
  await assert.rejects(thumbnailService.getThumbnail({ drive_id: heldFile, modified_time: sourceTime }));
  assert.equal(read.mock.callCount(), before, "academic hold rejects before visiting thumbnail storage");
});

test("thumbnail inserts and updates do not read or return binary rows", async () => {
  const model = require("../src/models/driveThumbnailModel");
  const driveId = prefix + "-upsert-fixture";
  const statements = [];
  const observe = ({ sql }) => {
    if (sql.includes('"drive_thumbnails"')) statements.push(sql);
  };
  db.on("query", observe);
  try {
    const versions = [
      { mime_type: "image/png", bytes: Buffer.from("fixture-original"), source_modified_time: new Date("2026-11-01T01:00:00Z") },
      { mime_type: "image/webp", bytes: Buffer.from("fixture-updated"), source_modified_time: new Date("2026-11-02T01:00:00Z") },
    ];
    for (const version of versions) {
      statements.length = 0;
      await model.upsert({ drive_id: driveId, ...version });
      assert.equal(statements.length, 1, "write takes one statement");
      assert.match(statements[0], /^insert into .* on conflict \("drive_id"\) do update set /i);
      assert.doesNotMatch(statements[0], /\b(select|returning)\b/i);
      const current = await model.findByDriveId(driveId);
      assert.deepEqual(current, version, "intentional read returns the exact three thumbnail fields");
      const fresh = await model.findByDriveId(driveId, version.source_modified_time);
      assert.deepEqual(fresh, version);
      const stale = await model.findByDriveId(driveId, new Date("2026-11-03T01:00:00Z"));
      assert.equal(stale, undefined, "known superseded thumbnail is filtered before any bytes are returned");
      const record = await db("drive_thumbnails").select("generated_at").where({ drive_id: driveId }).first();
      assert.ok(record.generated_at instanceof Date);
    }
  } finally {
    db.removeListener("query", observe);
    await db("drive_thumbnails").where({ drive_id: driveId }).delete();
  }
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
  assert.deepEqual(before.files.filter((item) => ["Z notes.pdf", "A notes.pdf"].includes(item.name)).map((item) => item.name), ["Z notes.pdf", "A notes.pdf"]);
  await db("drive_nodes").where({ drive_id: ordered[2].drive_id }).update({ name: "Renamed notes.pdf", position: 4 });
  await db("drive_nodes").where({ drive_id: ordered[3].drive_id }).del();
  const after = await compare();
  assert.ok(after.files.some((item) => item.name === "Renamed notes.pdf"));
  const removedApplicationId = await appId(ordered[3].drive_id);
  assert.ok(!after.files.some((item) => item.nodeId === removedApplicationId));
});

// A temporary editorial privacy hold is stronger than entitlement, admin role,
// an old share, pending checkout or already-cached delivery. The source and
// saved records must remain so the owner can reverse a verified false alarm.
test("academic review hold contains a file across catalog, APIs and previous access", async (t) => {
  const stream = t.mock.method(require("../src/services/driveService"), "streamFile", async () => {
    assert.fail("held PDF must never reach the Drive stream");
  });
  const raster = t.mock.method(thumbnailService, "getThumbnail", async () => {
    assert.fail("held PDF must never reach the thumbnail cache or provider");
  });
  const share = await shares.createShare({ driveId: heldFile, createdBy: admin.id, permission: "preview", expiresInDays: 1 });
  await db("saved_files").insert({ user_id: student.id, drive_id: heldFile });
  const publicPaths = [
    "/api/public/library/files/" + heldFile,
    "/api/public/library/files/" + heldFile + "/thumbnail",
    "/api/drive/shares/" + share.token,
    "/api/drive/shares/" + share.token + "/preview",
  ];
  for (const path of publicPaths) assert.equal((await request(path)).status, 404, path.replace(share.token, "[share]"));
  for (const session of [cookie(admin), cookie(student)]) {
    for (const action of ["", "/preview", "/thumbnail", "/download", "/share"]) {
      const response = await request("/api/drive/files/" + heldFile + action, {
        session, extraHeaders: { range: "bytes=0-1", "if-none-match": '"' + heldFile + ':v"' },
      });
      assert.equal(response.status, 404, action);
    }
  }
  const removed = await request("/seo/resource/" + heldFile + "/private-review-fixture-pdf");
  assert.equal(removed.status, 404);
  assert.equal(removed.headers.get("cache-control"), "no-store");
  assert.equal(removed.headers.get("x-robots-tag"), "noindex, nofollow");
  for (const [path, session] of [
    ["/seo/folder/" + holdFolder + "/semester-3"],
    ["/seo/sitemap.xml"],
    ["/api/public/library/nodes/" + holdFolder],
    ["/api/public/library/search?q=review%20fixture"],
    ["/api/search?q=review%20fixture", cookie(student)],
    ["/api/drive/nodes/" + holdFolder, cookie(student)],
    ["/api/saved", cookie(student)],
  ]) {
    const response = await request(path, { session });
    assert.equal(response.status, 200, path);
    assert.ok(!(await response.text()).includes(heldFile), path);
  }
  const deniedCheckout = await request("/api/payments/guest/checkout", { method: "POST", body: { driveId: heldFile } });
  assert.equal(deniedCheckout.status, 400);
  assert.match(await deniedCheckout.text(), /Choose a valid resource/);
  assert.equal((await request("/api/public/library/files/" + referenceFile)).status, 200);
  assert.equal((await db("drive_nodes").where({ drive_id: heldFile }).first("drive_id")).drive_id, heldFile);
  assert.equal((await db("saved_files").where({ drive_id: heldFile }).first("drive_id")).drive_id, heldFile);
  assert.equal(stream.mock.callCount(), 0);
  assert.equal(raster.mock.callCount(), 0);
});

test("native and verified Office previews preserve original authorization and never return Office source bytes", async (t) => {
  const drive = require("../src/services/driveService");
  const resolver = require("../src/services/privateDocumentPreview");
  const txt = Buffer.from("Title,Count\nPractice,4\n");
  const privatePdf = Buffer.from("%PDF-1.7\n% isolated derivative fixture\n%%EOF");
  const csvId = prefix + "-native-csv";
  const officeId = prefix + "-office-source";
  const derivativeId = "synthetic-private-pdf-not-in-library";
  await db("drive_nodes").insert([
    { drive_id: csvId, parent_drive_id: year3Folder, name: "Practice.csv", kind: "file", mime_type: "text/csv", depth: 2, path: "Year 3/Practice.csv", size_bytes: txt.length },
    { drive_id: officeId, parent_drive_id: year3Folder, name: "Practice.docx", kind: "file", mime_type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", depth: 2, path: "Year 3/Practice.docx", size_bytes: 920 },
  ]);
  const find = t.mock.method(resolver, "resolvePrivateDocumentPreview", async node =>
    node.drive_id === officeId ? { driveId: derivativeId, sizeBytes: privatePdf.length } : null);
  const read = t.mock.method(drive, "readBoundedPreview", async id => {
    if (id === csvId) return txt;
    assert.equal(id, derivativeId, "Office source is never read by the viewer");
    return privatePdf;
  });
  const path = id => "/api/drive/files/" + id;
  const owner = { session: cookie(admin) };
  assert.equal((await request(path(officeId) + "/preview")).status, 401);
  assert.equal((await request(path(officeId) + "/preview", { session: cookie(student) })).status, 402);
  assert.equal(find.mock.callCount(), 0);
  assert.equal(read.mock.callCount(), 0);

  const dto = await (await request(path(officeId), owner)).json();
  assert.equal(dto.data.node.previewKind, "pdf");
  assert.ok(!JSON.stringify(dto).includes(derivativeId));
  const render = await request(path(officeId) + "/preview", owner);
  assert.equal(render.headers.get("content-type"), "application/pdf");
  assert.equal(render.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(Buffer.from(await render.arrayBuffer()), privatePdf);
  const plain = await request(path(csvId) + "/preview", owner);
  assert.equal(plain.headers.get("content-type"), "text/plain; charset=utf-8");
  assert.equal(plain.headers.get("x-content-type-options"), "nosniff");
  assert.deepEqual(Buffer.from(await plain.arrayBuffer()), txt);

  find.mock.mockImplementation(async () => null);
  assert.equal((await request(path(officeId) + "/preview", owner)).status, 415);
  assert.equal(read.mock.callCount(), 2);
});

test("Office pilot authorizes the original and rejects same-sized replacement PDF bytes", async (t) => {
  const drive = require("../src/services/driveService");
  const { artifactName } = require("../src/services/privateDocumentPreview");
  const sourceId = prefix + "-office-pilot-source";
  const derivative = "synthetic-pinned-office-pdf";
  const output = "synthetic-office-output-folder";
  const rootDrive = "synthetic-office-drive-root";
  const dir = "application/vnd.google-apps.folder";
  const mime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  const ownerId = "office-pilot-owner";
  const readerId = "office-pilot-reader";
  const ownerEntry = { id:ownerId,type:"user",role:"owner" };
  const readerEntry = { id:readerId,type:"user",role:"reader" };
  const content = Buffer.from("%PDF-1.7\\n% approved synthetic PDF A\\n%%EOF");
  const altered = Buffer.from(content.toString().replace("PDF A","PDF B"));
  const hash = input => createHash("sha256").update(input).digest("hex");
  const version = "25";
  const ancestry = [sourceId,year3Folder,ROOT,rootDrive];
  const shared = [sourceId,year3Folder,ROOT];
  const source = {
    id:sourceId,mimeType:mime,parents:[year3Folder],modifiedTime:cdnModified,version,
  };
  const config = {
    GOOGLE_DOCUMENT_PREVIEW_FOLDER_ID:output,
    GOOGLE_DOCUMENT_PREVIEW_SOURCE_PILOT:JSON.stringify({ ownerPermissionId:ownerId,sources:[{
      sourceId,version,derivative:{id:derivative,sha256:hash(content)},
      chain:ancestry.map(id => ({
        id,aclSha256:hash(JSON.stringify([[ownerId,["owner",[]]],
          ...(shared.includes(id) ? [[readerId,["reader",[]]]] : [])])),
      })),
    }] }),
  };
  const old = Object.fromEntries(Object.keys(config).map(key => [key,process.env[key]]));
  t.after(() => {
    for (const [key,value] of Object.entries(old)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  Object.assign(process.env,config);
  await db("drive_nodes").insert({
    drive_id:sourceId,parent_drive_id:year3Folder,name:"Pilot.docx",kind:"file",mime_type:mime,
    modified_time:cdnModified,depth:2,path:"Year 3/Pilot.docx",size_bytes:920,
  });
  const entries = {
    [sourceId]:source,
    [year3Folder]:{id:year3Folder,mimeType:dir,parents:[ROOT]},
    [ROOT]:{id:ROOT,mimeType:dir,parents:[rootDrive]},
    [rootDrive]:{id:rootDrive,mimeType:dir},
    [output]:{id:output,mimeType:dir,parents:[rootDrive]},
    [derivative]:{id:derivative,mimeType:"application/pdf",parents:[output],
      name:artifactName(sourceId,version),size:String(content.length),sha256Checksum:hash(content)},
  };
  const getClient = t.mock.method(drive,"getDriveClient",() => ({
    about:{get:async () => ({data:{user:{permissionId:ownerId}}})},
    files:{
      get:async ({fileId}) => ({data:fileId === "root" ? {id:rootDrive} : {
        ...entries[fileId],owners:[{permissionId:ownerId}],trashed:false,shared:shared.includes(fileId),
      }}),
      list:async () => ({data:{incompleteSearch:false,files:[{id:derivative}]}}),
    },
    permissions:{list:async ({fileId}) => ({data:{permissions:shared.includes(fileId)
      ? [ownerEntry,readerEntry] : [ownerEntry]}})},
  }));
  let fixture = content;
  const read = t.mock.method(drive,"readBoundedPreview",async (fileId) => {
    assert.equal(fileId,derivative,"Office source bytes are never requested");
    return fixture;
  });
  const filePath = "/api/drive/files/" + sourceId;
  const headers = { Range:"bytes=0-7" };
  assert.equal((await request(filePath + "/preview",{extraHeaders:headers})).status,401);
  assert.equal((await request(filePath + "/preview",{session:cookie(student),extraHeaders:headers})).status,402);
  assert.equal(getClient.mock.callCount(),0);
  assert.equal(read.mock.callCount(),0);
  const auth = {session:cookie(admin)};
  const meta = await (await request(filePath,auth)).json();
  assert.equal(meta.data.node.previewKind,"pdf");
  assert.ok(!JSON.stringify(meta).includes(derivative));
  assert.ok(!JSON.stringify(meta).includes(hash(content)));
  const ok = await request(filePath + "/preview",{...auth,extraHeaders:headers});
  assert.equal(ok.status,200,"Range receives the complete, verified PDF, never a partial response");
  assert.equal(ok.headers.get("accept-ranges"),"none");
  assert.equal(ok.headers.get("content-range"),null);
  assert.equal(ok.headers.get("cache-control"),"private, no-store");
  assert.deepEqual(Buffer.from(await ok.arrayBuffer()),content);
  fixture = altered;
  assert.equal(fixture.length,content.length);
  const rejected = await request(filePath + "/preview",{...auth,extraHeaders:headers});
  assert.equal(rejected.status,415);
  assert.ok(!(await rejected.text()).includes("synthetic PDF B"));
  assert.equal(read.mock.callCount(),2);
});

test("Excel and Google-native originals stay private even when PDF derivatives are approved", async (t) => {
  const formats = [
    ["Practice.xls", "application/vnd.ms-excel"],
    ["Practice.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
    ["Practice Doc", "application/vnd.google-apps.document"],
    ["Practice Slides", "application/vnd.google-apps.presentation"],
    ["Practice Sheet", "application/vnd.google-apps.spreadsheet"],
  ];
  const drive = require("../src/services/driveService");
  const resolver = require("../src/services/privateDocumentPreview");
  const derivativeId = "synthetic-phase3-pdf-output";
  // A generated two-page PDF, with no source workbook or user data.
  const fixture = Buffer.from([
    "JVBERi0xLjQKMSAwIG9iago8PCAvVHlwZSAvQ2F0YWxvZyAvUGFnZXMgMiAwIFIgPj4KZW5kb2JqCjIgMCBvYmoKPDwgL1R",
    "5cGUgL1BhZ2VzIC9LaWRzIFszIDAgUiA0IDAgUl0gL0NvdW50IDIgPj4KZW5kb2JqCjMgMCBvYmoKPDwgL1R5cGUgL1BhZ2",
    "UgL1BhcmVudCAyIDAgUiAvTWVkaWFCb3ggWzAgMCAyMDAgMjAwXSAvUmVzb3VyY2VzIDw8ID4+IC9Db250ZW50cyA1IDAgU",
    "iA+PgplbmRvYmoKNCAwIG9iago8PCAvVHlwZSAvUGFnZSAvUGFyZW50IDIgMCBSIC9NZWRpYUJveCBbMCAwIDIwMCAyMDBd",
    "IC9SZXNvdXJjZXMgPDwgPj4gL0NvbnRlbnRzIDUgMCBSID4+CmVuZG9iago1IDAgb2JqCjw8IC9MZW5ndGggMTMgPj4Kc3R",
    "yZWFtCjAgMCAxMCAxMCByZQplbmRzdHJlYW0KZW5kb2JqCnhyZWYKMCA2CjAwMDAwMDAwMDAgNjU1MzUgZiAKMDAwMDAwMD",
    "AwOSAwMDAwMCBuIAowMDAwMDAwMDU4IDAwMDAwIG4gCjAwMDAwMDAxMjEgMDAwMDAgbiAKMDAwMDAwMDIyNSAwMDAwMCBuI",
    "AowMDAwMDAwMzI5IDAwMDAwIG4gCnRyYWlsZXIKPDwgL1NpemUgNiAvUm9vdCAxIDAgUiA+PgpzdGFydHhyZWYKMzkxCiUl",
    "RU9GCg==",
  ].join(""), "base64");
  await db("drive_nodes").insert(formats.map(([name, mime], index) => ({
    drive_id: prefix + "-phase3-" + index, parent_drive_id: year3Folder, name,
    kind: "file", mime_type: mime, depth: 2, path: "Year 3/" + name,
  })));
  const resolve = t.mock.method(resolver, "resolvePrivateDocumentPreview", async () => ({
    driveId: derivativeId, sizeBytes: fixture.length,
  }));
  const read = t.mock.method(drive, "readBoundedPreview", async (id) => {
    assert.equal(id, derivativeId, "never read the original workbook/native ID");
    return fixture;
  });
  const allowed = { session: cookie(admin) };
  const denied = { session: cookie(student) };
  for (const [index, [, mime]] of formats.entries()) {
    const path = "/api/drive/files/" + prefix + "-phase3-" + index;
    const initialLookups = resolve.mock.callCount();
    const initialReads = read.mock.callCount();
    assert.equal((await request(path + "/preview")).status, 401);
    assert.equal((await request(path + "/preview", denied)).status, 402);
    assert.equal(resolve.mock.callCount(), initialLookups);
    assert.equal(read.mock.callCount(), initialReads);
    const result = await (await request(path, allowed)).json();
    assert.equal(result.data.node.mimeType, mime);
    assert.equal(result.data.node.previewKind, "pdf");
    assert.ok(!JSON.stringify(result).includes(derivativeId));
    const preview = await request(path + "/preview", allowed);
    assert.equal(preview.status, 200);
    assert.equal(preview.headers.get("content-type"), "application/pdf");
    assert.equal(preview.headers.get("cache-control"), "private, no-store");
    assert.deepEqual(Buffer.from(await preview.arrayBuffer()), fixture);
  }
  assert.equal(read.mock.callCount(), formats.length);
});

test("admin Office alias reuses authenticated metadata, PDF and original download without catalog exposure", async t => {
  const pilot = require("../src/services/adminOfficePilot");
  const media = require("../src/services/driveService");
  const alias = "private-office-bfs-docx";
  const route = "/api/drive/files/" + alias;
  const pdf = Buffer.from("%PDF-synthetic HTTP contract fixture");
  const original = Buffer.from("synthetic original network contract fixture");
  const hash = bytes => createHash("sha256").update(bytes).digest("hex");
  const outputId = "isolated-office-output";
  const sourceId = "isolated-office-source";
  const resolution = {
    pdf:{driveId:outputId,sizeBytes:pdf.length,sha256:hash(pdf)},
    original:{size:original.length,sha256:hash(original)},
    node:{drive_id:sourceId,mime_type:"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      modified_time:"2026-01-01T00:00:00Z"},
  };
  const resolver = t.mock.method(pilot,"resolveAdminOfficePilot", async () => resolution);
  const body = t.mock.method(media,"readBoundedPreview", async id => id===outputId ? pdf : original);
  for (const suffix of ["","/preview","/download"]) {
    assert.equal((await request(route+suffix)).status,401);
    assert.equal((await request(route+suffix,{session:cookie(student)})).status,404);
  }
  assert.equal(resolver.mock.callCount(),0);
  assert.equal(body.mock.callCount(),0);
  for (const id of [alias,sourceId,outputId]) {
    assert.equal((await request("/api/public/library/files/"+id)).status,404);
  }
  const session = cookie(admin);
  const metadata = await request(route,{session});
  assert.equal(metadata.status,200);
  assert.equal(metadata.headers.get("cache-control"),"private, no-store");
  assert.equal(metadata.headers.get("x-robots-tag"),"noindex, nofollow");
  const raw = await metadata.text();
  assert.equal(JSON.parse(raw).data.node.nodeId,alias);
  assert.ok(!raw.includes(sourceId) && !raw.includes(outputId));
  const preview = await request(route+"/preview",{session,extraHeaders:{range:"bytes=0-4"}});
  assert.equal(preview.status,200);
  assert.equal(preview.headers.get("accept-ranges"),"none");
  assert.equal(preview.headers.get("content-type"),"application/pdf");
  assert.deepEqual(Buffer.from(await preview.arrayBuffer()),pdf);
  const download = await request(route+"/download",{session});
  assert.equal(download.status,200);
  assert.match(download.headers.get("content-disposition"),/attachment;.*BFS Queue Lab\.docx/);
  assert.deepEqual(Buffer.from(await download.arrayBuffer()),original);
  body.mock.mockImplementation(async ()=>Buffer.from("wrong bytes"));
  for (const suffix of ["/preview","/download"]) {
    assert.equal((await request(route+suffix,{session})).status,415);
  }
  resolver.mock.mockImplementation(async ()=>null);
  for (const suffix of ["","/preview","/download"]) {
    assert.equal((await request(route+suffix,{session})).status,404);
  }
});

test("saved root files do not repeat ancestry reads and deep permissions follow the live parent chain", async () => {
  const account = (await db("users").insert({ name: "Saved", role: "student", email: address("saved") }).returning("*"))[0];
  const folders = Array.from({ length: 8 }, (_, i) => ({
    drive_id: prefix + "-chain-" + i,
    parent_drive_id: i ? prefix + "-chain-" + (i - 1) : year3Folder,
    kind: "folder", name: "Branch", path: "Branch", depth: i + 2, mime_type: "application/vnd.google-apps.folder",
  }));
  const files = Array.from({ length: 12 }, (_, i) => ({
    drive_id: prefix + "-direct-" + i, parent_drive_id: i ? ROOT : folders.at(-1).drive_id,
    name: "Book " + i, path: "Book " + i, depth: i ? 1 : 10, kind: "file", mime_type: "application/pdf",
  }));
  await db("drive_nodes").insert(folders.concat(files));
  await db("saved_files").insert(files.map(row => ({ drive_id: row.drive_id, user_id: account.id })));
  await resourceIds.ensure(files.map(row => row.drive_id));
  const resource = await appId(files[0].drive_id);
  async function check(underYear, paid = false) {
    let reads = 0;
    const observe = query => { if (query.sql.includes('"drive_nodes"')) reads++; };
    db.on("query", observe);
    try {
      const response = await fetch(origin + "/api/saved", { headers: { cookie: cookie(account) } });
      assert.equal(response.status, 200);
      const body = await response.text();
      assert.ok(!body.includes(prefix));
      const saved = JSON.parse(body).data.files;
      assert.equal(saved.length, files.length);
      for (const row of saved) {
        const protectedFile = underYear && row.driveId === resource;
        assert.equal(row.protected, protectedFile);
        assert.equal(row.canPreview, !protectedFile || paid);
        assert.equal(row.canDownload, false);
      }
      assert.equal(reads, 2, "one joined listing and one ancestry query regardless of row count or depth");
    } finally {
      db.removeListener("query", observe);
    }
  }
  await check(true);
  await db("drive_nodes").where({ drive_id: folders[0].drive_id }).update({ parent_drive_id: ROOT });
  await check(false);
  await db("drive_nodes").where({ drive_id: folders[0].drive_id }).update({ parent_drive_id: year3Folder });
  await check(true);

  const access = require("../src/models/semesterAccessModel");
  const [payment] = await db("payment_requests").insert({
    user_id: account.id, amount_rupees: 9, payment_reference: "SK-" + prefix.slice(15, 27),
    status: "approved", source_course_slug: "fixture-course",
  }).returning("id");
  try {
    const pass = await access.upsertForUser(account.id, {
      payment_request_id: payment.id, ends_at: new Date(Date.now() + 3600000),
    });
    await check(true, true);
    await access.setRevoked(pass.id, true, admin.id);
    await check(true);
  } finally {
    await db("semester_access").where({ user_id: account.id }).del();
    await db("payment_requests").where({ id: payment.id }).del();
  }
});

test("batched breadcrumbs match isolated walks on all 64 three-node parent graphs", async () => {
  const model = require("../src/models/driveNodeModel");
  const rows = [];
  // Each parent is one of three nodes or an absent external root. Include
  // cycles, self-links, branches sharing a parent and duplicate display names.
  for (let graph = 0; graph < 64; graph++) {
    const id = index => prefix + "-graph-" + graph + "-" + index;
    for (let i = 0; i < 3; i++) {
      rows.push({
        drive_id: id(i), parent_drive_id: id((graph >> (2 * i)) & 3), kind: "folder",
        name: i === 0 ? "Year 3" : "Unit", path: "Unit", depth: 1, mime_type: "application/vnd.google-apps.folder",
      });
    }
  }
  await db("drive_nodes").insert(rows);
  const actual = await model.findAncestorsForNodes(rows.map(row => ({
    nodeId: row.drive_id, parentDriveId: row.parent_drive_id,
  })));
  const index = new Map(rows.map(row => [row.drive_id, row]));
  for (const row of rows) {
    const expected = [];
    let cursor = row;
    const visited = new Set([row.drive_id]);
    while (index.has(cursor.parent_drive_id) && !visited.has(cursor.parent_drive_id)) {
      cursor = index.get(cursor.parent_drive_id);
      expected.unshift({ nodeId: cursor.drive_id, name: cursor.name });
      visited.add(cursor.drive_id);
    }
    assert.deepEqual(actual.get(row.drive_id), expected);
  }
});

test("a saved note and Drive file in the same academic year share one entitlement decision", async t => {
  const [account] = await db("users").insert({
    name: "Mixed", email: address("mixed"), role: "student",
  }).returning("*");
  const [year] = await db("years").insert({ label: "Year 3", order_index: 9831 }).returning("id");
  t.after(() => db("years").where({ id: year.id }).del());
  const [semester] = await db("semesters").insert({ year_id: year.id, label: "Semester 5", order_index: 9831 }).returning("id");
  const [subject] = await db("subjects").insert({ semester_id: semester.id, name: "Physics" }).returning("id");
  const [note] = await db("notes").insert({
    subject_id: subject.id, drive_file_id: prefix + "-legacy", title: "Lecture", status: "published",
  }).returning("id");
  await db("saved_notes").insert({ user_id: account.id, note_id: note.id });
  await db("saved_files").insert({ user_id: account.id, drive_id: year3File });
  await appId(year3File);
  const queries = [];
  const record = query => queries.push(query.sql);
  db.on("query", record);
  try {
    const response = await fetch(origin + "/api/saved", { headers: { cookie: cookie(account) } });
    assert.equal(response.status, 200);
    const { data } = await response.json();
    for (const item of [data.notes[0], data.files[0]]) {
      assert.equal(item.protected, true);
      assert.equal(item.canPreview, false);
      assert.equal(item.canDownload, false);
      assert.equal(item.accessCode, "PAYMENT_REQUIRED");
      assert(!Object.hasOwn(item, "year_label"));
    }
    assert.equal(queries.filter(sql => sql.includes('"semester_access"')).length, 1);
    assert.equal(queries.filter(sql => sql.includes('"payment_requests"')).length, 1);
  } finally {
    db.removeListener("query", record);
  }
});
