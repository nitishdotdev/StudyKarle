const assert = require("node:assert/strict");
const { before, after, test } = require("node:test");
const { randomUUID } = require("node:crypto");

if (process.env.DATABASE_URL || !/^studykarle_course_test_[a-z0-9_]+$/i.test(process.env.DB_NAME || "")) {
  throw new Error("Run against a dedicated studykarle_course_test_ database");
}
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "checkout_refresh_jwt_secret_for_tests_only";
process.env.CHECKOUT_SIGNING_SECRET = "checkout_refresh_signing_secret_for_tests_only";
process.env.GUEST_CHECKOUT_TOKEN_TTL_MINUTES = "30";
process.env.PAYMENT_UPI_ID = "test@upi";
process.env.PAYMENT_ACCESS_ENDS_AT = "2099-12-31T18:30:00Z";
process.env.GOOGLE_DRIVE_FOLDER_ID = "test-payment-root";
process.env.GUEST_SUBMIT_RATE_LIMIT_MAX = "500";
process.env.GUEST_CHECKOUT_RATE_LIMIT_MAX = "500";

const db = require("../src/config/db");
const payments = require("../src/services/paymentService");
const paymentModel = require("../src/models/paymentRequestModel");
const token = require("../src/services/tokenService");
const app = require("../src/app");

const prefix = "refresh-" + randomUUID();
const address = (purpose) => prefix + "-" + purpose + "@example.com";
const driveId = prefix + "-pdf";
let resourceId;
const mapping = require("../src/models/driveResourceIdModel");
const paymentIds = [];
const userIds = [];
let listener, origin;

const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const proofFile = { buffer: pngBytes, mimeType: "image/png", originalName: "proof.png", size: pngBytes.length };

async function request(path, { method = "GET", body } = {}) {
  const headers = {};
  if (method !== "GET") {
    const csrfResponse = await fetch(origin + "/api/csrf-token");
    const csrf = (await csrfResponse.json()).data.csrfToken;
    headers.cookie = csrfResponse.headers.get("set-cookie").split(";")[0];
    headers["x-requested-with"] = "XMLHttpRequest";
    headers["x-csrf-token"] = csrf;
    headers["content-type"] = "application/json";
  }
  return fetch(origin + path, { method, headers, body: body && JSON.stringify(body) });
}

function proofForm(input) {
  const form = new FormData();
  for (const [key, value] of Object.entries(input)) form.set(key, value);
  form.set("screenshot", new Blob([pngBytes], { type: "image/png" }), "proof.png");
  return fetch(origin + "/api/payments/guest/submit", { method: "POST", headers: csrfHeaders(), body: form });
}

let cachedCsrf = null;
function csrfHeaders() {
  return cachedCsrf ? { cookie: cachedCsrf.cookie, "x-requested-with": "XMLHttpRequest", "x-csrf-token": cachedCsrf.token } : {};
}

async function primeCsrf() {
  const response = await fetch(origin + "/api/csrf-token");
  cachedCsrf = {
    token: (await response.json()).data.csrfToken,
    cookie: response.headers.get("set-cookie").split(";")[0],
  };
}

async function student(email) {
  const [account] = await db("users").insert({ name: "Refresh Test", email, role: "student" }).returning("*");
  userIds.push(account.id);
  return account;
}

async function pendingRow(input) {
  const [row] = await db("payment_requests").insert({
    payment_reference: "SK-" + randomUUID().replace(/-/g, "").slice(0, 16).toUpperCase(),
    amount_rupees: 9, status: "pending", ...input,
  }).returning("*");
  paymentIds.push(row.id);
  return row;
}

before(async () => {
  await db("drive_nodes").insert({
    drive_id: driveId, parent_drive_id: "test-payment-root", name: "Fixture.pdf",
    mime_type: "application/pdf", kind: "file", depth: 2, path: "Year 4/Fixture.pdf",
  });
  await mapping.ensure([driveId]);
  resourceId = (await mapping.publicIds([driveId])).get(driveId);
  listener = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => listener.once("listening", resolve).once("error", reject));
  origin = "http://127.0.0.1:" + listener.address().port;
  await primeCsrf();
});

after(async () => {
  if (listener) await new Promise((resolve) => listener.close(resolve));
  try {
    await db("payment_requests").whereIn("id", paymentIds).del();
    await db("users").whereIn("id", userIds).del();
    await db("drive_nodes").where({ drive_id: driveId }).del();
  } finally {
    await db.destroy();
  }
});

test("an expired checkout token is refused with a refresh code and writes no payment row", async () => {
  const reference = "SK-EXPIRED00000001";
  const stale = require("../src/services/paymentService").issueCheckoutToken(reference, resourceId, Date.now() - 31 * 60 * 1000);
  const response = await proofForm({ paymentReference: reference, driveId: resourceId, checkoutToken: stale.token, name: "Stale Guest", email: address("stale") });
  assert.equal(response.status, 410);
  const body = await response.json();
  assert.equal(body.code, "CHECKOUT_TOKEN_EXPIRED");
  assert.equal(await db("payment_requests").where({ payment_reference: reference }).first(), undefined);
});

test("refresh keeps the payment reference, and the refreshed token submits once", async () => {
  const reference = "SK-REFRESH0000001A";
  const oldTime = Date.now() - 45 * 60 * 1000;
  const legacyJson = JSON.stringify({ v: 2, ref: reference, drv: driveId, iat: oldTime, exp: oldTime + 30 * 60 * 1000 });
  const stale = { token: Buffer.from(legacyJson).toString("base64url") + "." + require("node:crypto").createHmac("sha256", process.env.CHECKOUT_SIGNING_SECRET).update("studykarle-checkout-v2." + legacyJson).digest("base64url") };
  const refreshed = await request("/api/payments/guest/refresh", {
    method: "POST",
    body: { reference, driveId, checkoutToken: stale.token },
  });
  assert.equal(refreshed.status, 200);
  assert.equal(refreshed.headers.get("cache-control"), "private, no-store");
  const { data } = await refreshed.json();
  assert.equal(data.paymentReference, reference);
  assert.equal(data.refreshed, true);
  assert.equal(data.resourceId, resourceId);
  assert.equal(JSON.parse(Buffer.from(data.checkoutToken.split(".")[0], "base64url")).resource, resourceId);
  assert.equal(JSON.stringify(data).includes(driveId), false);
  assert.ok(data.checkoutToken && data.checkoutToken !== stale.token);

  const email = address("refreshed");
  const submit = await proofForm({ paymentReference: reference, driveId: resourceId, checkoutToken: data.checkoutToken, name: "Refreshed Guest", email });
  assert.equal(submit.status, 200);
  const row = await db("payment_requests").where({ payment_reference: reference }).first();
  paymentIds.push(row.id);
  assert.equal(row.guest_email, email);
  assert.equal(row.payment_reference, reference);
  assert.equal(row.requested_drive_id, driveId);
});

test("a normally issued legacy checkout can submit the existing reference during its valid lifetime", async () => {
  const reference = "SK-LEGACY0000001B";
  const issuedAt = Date.now() - 60 * 1000;
  const legacyJson = JSON.stringify({ v: 2, ref: reference, drv: driveId, iat: issuedAt, exp: issuedAt + 30 * 60 * 1000 });
  const checkoutToken = Buffer.from(legacyJson).toString("base64url") + "." +
    require("node:crypto").createHmac("sha256", process.env.CHECKOUT_SIGNING_SECRET).update("studykarle-checkout-v2." + legacyJson).digest("base64url");
  const email = address("legacy-valid");
  const result = await proofForm({ paymentReference: reference, driveId, checkoutToken, name: "Existing checkout", email });
  assert.equal(result.status, 200);
  const row = await db("payment_requests").where({ payment_reference: reference }).first();
  paymentIds.push(row.id);
  assert.equal(row.requested_drive_id, driveId);
  assert.equal(row.guest_email, email);
  assert.equal((await db("payment_requests").where({ payment_reference: reference })).length, 1);
});
test("new checkout cannot use an application resource with no mapping", async () => {
  const result = await request("/api/payments/guest/checkout", { method: "POST", body: { driveId: randomUUID() } });
  assert.equal(result.status, 400);
});

test("a consumed reference cannot be refreshed or submitted again", async () => {
  const quote = await request("/api/payments/guest/checkout", { method: "POST", body: { driveId: resourceId } });
  const { data } = await quote.json();
  const first = await proofForm({ paymentReference: data.paymentReference, driveId: resourceId, checkoutToken: data.checkoutToken, name: "First Use", email: address("consumed-1") });
  assert.equal(first.status, 200);
  paymentIds.push((await db("payment_requests").where({ payment_reference: data.paymentReference }).first()).id);

  const refresh = await request("/api/payments/guest/refresh", {
    method: "POST",
    body: { reference: data.paymentReference, driveId: resourceId, checkoutToken: data.checkoutToken },
  });
  assert.equal(refresh.status, 409);
  const notice = await refresh.json();
  assert.equal(notice.code, "CHECKOUT_ALREADY_SUBMITTED");
  assert.match(notice.message, /do not pay again/i);
  assert.doesNotMatch(JSON.stringify(notice), /@|pending|approved|rejected|token/i);

  const second = await proofForm({ paymentReference: data.paymentReference, driveId: resourceId, checkoutToken: data.checkoutToken, name: "Second Use", email: address("consumed-2") });
  assert.equal(second.status, 409);
  assert.deepEqual(await second.json(), notice);
  const rows = await db("payment_requests").where({ payment_reference: data.paymentReference });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].guest_email, address("consumed-1"));
  const mismatched = await request("/api/payments/guest/refresh", {
    method: "POST",
    body: { reference: data.paymentReference, driveId: "wrong-resource", checkoutToken: data.checkoutToken },
  });
  assert.equal(mismatched.status, 400);
  assert.notEqual((await mismatched.json()).code, "CHECKOUT_ALREADY_SUBMITTED");
});

test("refresh rejects a tampered token and a token for another resource", async () => {
  const reference = "SK-TAMPER00000001A";
  const issued = require("../src/services/paymentService").issueCheckoutToken(reference, resourceId);
  const sig = issued.token.split(".")[1];
  const tampered = Buffer.from(JSON.stringify({ v: 2, ref: reference, resource: resourceId, iat: Date.now(), exp: Date.now() + 9e9 })).toString("base64url") + "." + sig;
  const forged = await request("/api/payments/guest/refresh", { method: "POST", body: { reference, driveId: resourceId, checkoutToken: tampered } });
  assert.equal(forged.status, 400);
  const otherResource = await request("/api/payments/guest/refresh", { method: "POST", body: { reference, driveId: "other-file", checkoutToken: issued.token } });
  assert.equal(otherResource.status, 400);
});

test("logged-in proof normalizes the UTR and rejects a duplicate from another student", async () => {
  const first = await student(address("utr-a"));
  const second = await student(address("utr-b"));
  await pendingRow({ user_id: first.id, guest_email: null, guest_name: null });
  await pendingRow({ user_id: second.id, guest_email: null, guest_name: null });

  const normalized = await payments.submitProof(first, proofFile, "  abc12345 ");
  assert.equal(normalized.utr, "ABC12345");

  await assert.rejects(payments.submitProof(second, proofFile, "abc12345"), (err) => err.statusCode === 409);
  await assert.rejects(payments.submitProof(second, proofFile, "BAD!REF"), (err) => err.statusCode === 400);
});

test("concurrent logged-in submissions with the same UTR leave exactly one live claim", async () => {
  const a = await student(address("race-a"));
  const b = await student(address("race-b"));
  await pendingRow({ user_id: a.id, guest_email: null, guest_name: null });
  await pendingRow({ user_id: b.id, guest_email: null, guest_name: null });
  const results = await Promise.allSettled([
    payments.submitProof(a, proofFile, "RACE000111"),
    payments.submitProof(b, proofFile, "RACE000111"),
  ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  const claims = await db("payment_requests").where({ utr: "RACE000111" }).whereNot({ status: "rejected" });
  assert.equal(claims.length, 1);
});

test("ordinary payment reads omit legacy proof bytes; the authorized screenshot reader retains them", async () => {
  const owner = await student(address("projection"));
  const other = await student(address("projection-other"));
  const proof = Buffer.alloc(256 * 1024, 0x5a);
  const legacy = await pendingRow({
    user_id: owner.id, requested_drive_id: driveId, submitted_at: new Date(),
    proof_bytes: proof, proof_mime_type: "image/png", proof_size_bytes: null,
  });
  const lookup = await paymentModel.findByReference(legacy.payment_reference);
  assert.deepEqual(Object.keys(lookup).sort(), ["requested_drive_id", "submitted_at"]);
  const latest = await paymentModel.findLatestByUser(owner.id);
  const metadata = await paymentModel.findById(legacy.id);
  const updated = await paymentModel.update(legacy.id, { proof_mime_type: "image/png" });
  for (const row of [latest, metadata, updated]) assert.equal(Object.hasOwn(row, "proof_bytes"), false);
  assert.equal(metadata.proof_bytes_present, true);
  assert.equal((await payments.getMineById(owner, legacy.id)).hasScreenshot, true);
  await assert.rejects(payments.getMineById(other, legacy.id), (err) => err.statusCode === 404);
  assert.deepEqual((await payments.adminScreenshot(legacy.id)).bytes, proof);
});
