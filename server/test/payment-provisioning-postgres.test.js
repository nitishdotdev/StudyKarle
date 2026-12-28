const assert = require("node:assert/strict");
const { before, after, test } = require("node:test");
const { randomUUID } = require("node:crypto");
const bcrypt = require("bcryptjs");

if (process.env.DATABASE_URL || !/^studykarle_course_test_[a-z0-9_]+$/i.test(process.env.DB_NAME || "")) {
  throw new Error("Run against a dedicated studykarle_course_test_ database");
}
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "payment_integration_test_secret";
process.env.PAYMENT_UPI_ID = "test@upi";
process.env.PAYMENT_ACCESS_ENDS_AT = "2099-12-31T18:30:00Z";
process.env.GOOGLE_DRIVE_FOLDER_ID = "test-payment-root";
// Every test here shares one loopback IP; the per-email caps are what these tests exercise.
process.env.GUEST_SUBMIT_RATE_LIMIT_MAX = "500";
process.env.GUEST_CHECKOUT_RATE_LIMIT_MAX = "500";
const db = require("../src/config/db");
const bankConfirmation = { bankCreditConfirmed: true };
const approvePayment = row => payments.approve(admin, row.id, bankConfirmation);
const payments = require("../src/services/paymentService");
const auth = require("../src/services/authService");
const token = require("../src/services/tokenService");
const app = require("../src/app");

const prefix = "pay-" + randomUUID();
const address = (purpose) => prefix + "-" + purpose + "@example.com";
const paymentIds = [];
let admin, listener, origin;

async function student(email, role = "student") {
  const [account] = await db("users").insert({ name: "Test Account", email, role }).returning("*");
  return account;
}

async function payment(email, userId = null) {
  const [row] = await db("payment_requests").insert({
    user_id: userId, guest_email: email, guest_name: "Test Student",
    payment_reference: "SK-" + randomUUID().replace(/-/g, "").slice(0, 16).toUpperCase(),
    amount_rupees: 9, status: "pending", submitted_at: new Date(),
    proof_size_bytes: 10,
  }).returning("*");
  paymentIds.push(row.id);
  return row;
}

function cookie(user, version = user.token_version || 0) {
  return "studykarle_token=" + token.signToken(user.id, version);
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
    if (!(body instanceof FormData)) headers["content-type"] = "application/json";
  }
  return fetch(origin + path, { method, headers, body: body && (body instanceof FormData ? body : JSON.stringify(body)) });
}

const mapping = require("../src/models/driveResourceIdModel");
async function appId(storageId) {
  await mapping.ensure([storageId]);
  return (await mapping.publicIds([storageId])).get(storageId);
}

before(async () => {
  admin = await student(address("admin"), "admin");
  await db("drive_nodes").insert({
    drive_id: prefix + "-pdf", parent_drive_id: "test-payment-root", name: "Fixture.pdf",
    mime_type: "application/pdf", kind: "file", depth: 2, path: "Year 4/Fixture.pdf",
  });
  await mapping.ensure(["test-payment-root", prefix + "-pdf"]);
  listener = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => listener.once("listening", resolve).once("error", reject));
  origin = "http://127.0.0.1:" + listener.address().port;
});

after(async () => {
  if (listener) await new Promise((resolve) => listener.close(resolve));
  try {
    if (admin) await db("admin_activity").where({ admin_id: admin.id }).del();
    await db("semester_access").whereIn("payment_request_id", paymentIds).del();
    await db("payment_requests").whereIn("id", paymentIds).del();
    await db("pdf_activity").whereIn("user_id", db("users").select("id").whereLike("email", prefix + "%")).del();
    await db("users").whereLike("email", prefix + "%").del();
    await db("drive_nodes").whereLike("drive_id", prefix + "%").del();
  } finally {
    await db.destroy();
  }
});

test("only literal confirmation approves a proof while preserving its submitted reference", async () => {
  const account = await student(address("bank-match"));
  const row = await payment(account.email, account.id);
  const reference = "BANKMATCH" + row.id;
  await db("payment_requests").where({ id: row.id }).update({ utr: reference });
  const endpoint = "/api/admin/payments/" + row.id + "/approve";
  for (const body of [{}, { bankCreditConfirmed: false }, { bankCreditConfirmed: "true" }]) {
    const result = await request(endpoint, { method: "POST", session: cookie(admin), body });
    assert.equal(result.status, 400);
    assert.equal((await db("payment_requests").where({ id: row.id }).first()).status, "pending");
    assert.equal(await db("semester_access").where({ user_id: account.id }).first(), undefined);
  }
  const result = await request(endpoint, { method: "POST", session: cookie(admin), body: bankConfirmation });
  assert.equal(result.status, 200);
  assert.equal((await db("payment_requests").where({ id: row.id }).first()).utr, reference);
  await payments.approve(admin, row.id);
  const audit = await db("admin_activity").where({ action: "payment.bank_credit_confirmed", entity_id: row.id });
  assert.equal(audit.length, 1);
  assert.deepEqual(audit[0].meta, { referenceSource: "existing_reference" });
});

test("approval without a submitted reference preserves null and ignores an extra reference field", async () => {
  const account = await student(address("no-reference"));
  const row = await payment(account.email, account.id);
  const result = await request("/api/admin/payments/" + row.id + "/approve", {
    method: "POST", session: cookie(admin),
    body: { ...bankConfirmation, bankReference: "IGNORED" },
  });
  assert.equal(result.status, 200);
  assert.equal((await db("payment_requests").where({ id: row.id }).first()).utr, null);
  const audit = await db("admin_activity").where({ action: "payment.bank_credit_confirmed", entity_id: row.id }).first();
  assert.deepEqual(audit.meta, { referenceSource: "no_reference" });
});

test("duplicate stored references block both pending requests until reconciled", async () => {
  const a = await student(address("bank-duplicate-a"));
  const b = await student(address("bank-duplicate-b"));
  const first = await payment(a.email, a.id);
  const second = await payment(b.email, b.id);
  const reference = "BANKDUPLICATE" + first.id;
  await db("payment_requests").whereIn("id", [first.id, second.id]).update({ utr: reference });
  const results = await Promise.allSettled([first, second].map(approvePayment));
  assert.equal(results.filter(x => x.status === "rejected").length, 2);
  assert.equal((await db("semester_access").whereIn("user_id", [a.id, b.id])).length, 0);
  await payments.reject(admin, second.id, "Duplicate review fixture");
  await approvePayment(first);
  assert.equal((await db("payment_requests").where({id: first.id}).first()).utr, reference);
  assert.equal((await db("semester_access").whereIn("user_id", [a.id, b.id])).length, 1);
});

test("account deletion protects checkout history during approval but not a guest email claim", async () => {
  const linked = await student(address("delete-linked"));
  const row = await payment(linked.email, linked.id);
  const deletePath = user => "/api/admin/users/" + user.id;
  const options = {method: "DELETE", session: cookie(admin)};
  const [removed] = await Promise.all([request(deletePath(linked), options), approvePayment(row)]);
  assert.equal(removed.status, 409);
  assert.equal((await db("payment_requests").where({ id: row.id }).first()).status, "approved");
  assert.ok(await db("semester_access").where({ user_id: linked.id }).first());
  const unrelated = await student(address("delete-unrelated"));
  const guest = await payment(unrelated.email);
  assert.equal((await request(deletePath(unrelated), options)).status, 200);
  assert.equal((await db("payment_requests").where({ id: guest.id }).first()).user_id, null);
});

test("concurrent approvals of one payment issue one password and one entitlement", async () => {
  const row = await payment(address("same-payment"));
  const results = await Promise.all([approvePayment(row), approvePayment(row)]);
  assert.equal(results.filter((result) => result.temporaryPassword).length, 1);
  const account = await db("users").where({ email: row.guest_email }).first();
  assert.equal(results[0].payment.user_id, account.id);
  assert.equal(results[1].payment.user_id, account.id);
  assert.equal((await db("semester_access").where({ user_id: account.id })).length, 1);
});

test("concurrent guest and existing-account approvals serialize entitlement writes", async () => {
  const email = address("existing");
  const account = await student(email);
  const first = await payment(email);
  const second = await payment(email);
  const third = await payment(null, account.id);
  const result = await Promise.all([first, second, third].map((row) => approvePayment(row)));
  assert.deepEqual(result.map((r) => [r.payment.user_id, r.temporaryPassword]), Array(3).fill([account.id, null]));
  assert.equal((await db("semester_access").where({ user_id: account.id })).length, 1);
  assert.equal((await db("users").where({ id: account.id }).first()).password_hash, null);
});

test("different guest payments with the same email provision one account", async () => {
  const email = address("same-email");
  const first = await payment(email);
  const second = await payment(email);
  const results = await Promise.all([approvePayment(first), approvePayment(second)]);
  const accounts = await db("users").where({ email });
  assert.equal(accounts.length, 1);
  assert.equal(results.filter((result) => result.temporaryPassword).length, 1);
  assert.deepEqual(results.map((result) => result.payment.user_id), [accounts[0].id, accounts[0].id]);
  assert.equal((await db("semester_access").where({ user_id: accounts[0].id })).length, 1);
});

test("approval and rejection on one payment have exactly one winner", async () => {
  const row = await payment(address("race"));
  const results = await Promise.allSettled([payments.reject(admin, row.id, "Fixture"), approvePayment(row)]);
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  const stored = await db("payment_requests").where({ id: row.id }).first();
  assert.equal(stored.status, results[0].status === "fulfilled" ? "rejected" : "approved");
  assert.equal((await db("semester_access").where({ payment_request_id: row.id })).length, stored.status === "approved" ? 1 : 0);
});

test("a failed entitlement write rolls back newly provisioned account and payment approval", async () => {
  const row = await payment(address("rollback"));
  const name = "test_rollback_" + randomUUID().replace(/-/g, "");
  await db.raw("ALTER TABLE semester_access ADD CONSTRAINT ?? CHECK (payment_request_id <> " + Number(row.id) + ")", [name]);
  try {
    await assert.rejects(approvePayment(row), { code: "23514" });
    assert.equal(await db("users").where({ email: row.guest_email }).first(), undefined);
    const stored = await db("payment_requests").where({ id: row.id }).first();
    assert.equal(stored.status, "pending");
    assert.equal(stored.user_id, null);
  } finally {
    await db.raw("ALTER TABLE semester_access DROP CONSTRAINT ??", [name]);
  }
});

test("a payment for a non-student cannot be approved", async () => {
  for (const row of [await payment(admin.email), await payment(null, admin.id)]) {
    await assert.rejects(approvePayment(row), /student account/);
    assert.equal((await db("payment_requests").where({ id: row.id }).first()).status, "pending");
  }
});

test("reissue is admin-only, expires old credentials and rotates sessions through mandatory password change", async () => {
  const row = await payment(address("reissue"));
  const approved = await approvePayment(row);
  const account = await db("users").where({ id: approved.payment.user_id }).first();
  const oldSession = cookie(account);
  const path = "/api/admin/payments/" + row.id + "/reissue-credentials";
  const options = { method: "POST", body: {} };

  assert.equal((await request(path, options)).status, 401);
  assert.equal((await request(path, { ...options, session: oldSession })).status, 403);
  await db("users").where({ id: account.id }).update({ temporary_password_expires_at: new Date(0) });
  await assert.rejects(auth.login(account.email, approved.temporaryPassword), /Invalid email or password/);

  const reissue = await request(path, { ...options, session: cookie(admin) });
  assert.equal(reissue.status, 200);
  assert.equal(reissue.headers.get("cache-control"), "private, no-store");
  const { temporaryPassword, expiresAt } = (await reissue.json()).data;
  assert.ok(new Date(expiresAt) > new Date());
  assert.notEqual(temporaryPassword, approved.temporaryPassword);
  assert.equal((await request("/api/auth/me", { session: oldSession })).status, 401);
  await assert.rejects(auth.login(account.email, approved.temporaryPassword), /Invalid email or password/);
  const loggedIn = await auth.login(account.email, temporaryPassword);
  assert.equal(loggedIn.must_change_password, true);
  assert.ok(await bcrypt.compare(temporaryPassword, loggedIn.password_hash));

  const protectedPath = "/api/drive/files/" + await appId(prefix + "-pdf");
  assert.equal((await request(protectedPath, { session: cookie(loggedIn) })).status, 403);
  const newPassword = "NewStudyPassword1!";
  const changed = await request("/api/users/me/password", {
    method: "PATCH", session: cookie(loggedIn), body: { currentPassword: temporaryPassword, newPassword },
  });
  assert.equal(changed.status, 200);
  const events = await db("pdf_activity").where({ user_id: account.id });
  assert.deepEqual(events.map(event => event.activity_type), ["first_password_set"]);
  assert.ok(!JSON.stringify(events).includes(temporaryPassword));
  assert.equal((await request("/api/auth/me", { session: cookie(loggedIn) })).status, 401);
  const complete = await auth.login(account.email, newPassword);
  assert.equal(complete.must_change_password, false);
  assert.equal((await request(protectedPath, { session: cookie(complete) })).status, 200);
  assert.equal((await request(path, { ...options, session: cookie(admin) })).status, 409);
  const logs = await db("admin_activity").where({ admin_id: admin.id, action: "temporary_credentials_reissued" });
  assert.equal(logs.length, 1);
  assert.ok(!JSON.stringify(logs).includes(temporaryPassword));
});

test("credential-delivery marking is admin-only, validated, idempotent and audited without secrets", async () => {
  const row = await payment(address("delivery"));
  const unapproved = await payment(address("delivery-pending"));
  const approved = await approvePayment(row);
  const path = (id) => "/api/admin/payments/" + id + "/credentials-sent";
  const options = { method: "POST", body: {} };
  const plain = await student(address("plain-student"));

  assert.equal((await request(path(row.id), options)).status, 401);
  assert.equal((await request(path(row.id), { ...options, session: cookie(plain) })).status, 403);
  assert.equal((await request(path("not-a-number"), { ...options, session: cookie(admin) })).status, 400);
  assert.equal((await request(path("0"), { ...options, session: cookie(admin) })).status, 400);
  assert.equal((await request(path(unapproved.id), { ...options, session: cookie(admin) })).status, 409);

  const first = await request(path(row.id), { ...options, session: cookie(admin) });
  assert.equal(first.status, 200);
  assert.equal(first.headers.get("cache-control"), "private, no-store");
  const firstBody = (await first.json()).data;
  assert.equal(firstBody.recorded, true);
  assert.ok(firstBody.credentialsSentAt);

  const repeat = await request(path(row.id), { ...options, session: cookie(admin) });
  assert.equal(repeat.status, 200);
  const repeatBody = (await repeat.json()).data;
  assert.equal(repeatBody.recorded, false);
  assert.equal(new Date(repeatBody.credentialsSentAt).getTime(), new Date(firstBody.credentialsSentAt).getTime());

  const logs = await db("admin_activity").where({ admin_id: admin.id, action: "temporary_credentials_marked_sent" });
  assert.equal(logs.length, 1);
  assert.equal(logs[0].entity_type, "payment_requests");
  assert.equal(logs[0].entity_id, row.id);
  assert.ok(!JSON.stringify(logs).includes(approved.temporaryPassword));
});

test("legacy paid, newly approved and newly setup students can preview all four years", async (t) => {
  const account = await student(address("four-year-file-gate"));
  const session = cookie(account);
  const files = [];
  for (const year of [1, 2, 3, 4]) {
    const folderId = prefix + "-year-" + year;
    const driveId = folderId + "-fixture";
    const label = "Year " + year;
    files.push(driveId);
    await db("drive_nodes").insert([
      {
        drive_id: folderId, parent_drive_id: "test-payment-root", name: label, kind: "folder",
        mime_type: "application/vnd.google-apps.folder", depth: 1, path: label,
      },
      {
        drive_id: driveId, parent_drive_id: folderId, name: "Fixture.pdf", kind: "file",
        mime_type: "application/pdf", depth: 2, path: label + "/Fixture.pdf",
      },
    ]);
    const folderResource = await appId(folderId);
    const fileResource = await appId(driveId);
    const browse = await request("/api/public/library/nodes/" + folderResource);
    assert.equal(browse.status, 200, label);
    assert.equal((await browse.json()).data.files[0].nodeId, fileResource, label);
    for (const suffix of ["/preview", "/download"]) {
      const endpoint = "/api/drive/files/" + fileResource + suffix;
      assert.equal((await request(endpoint)).status, 401, label + suffix);
      assert.equal((await request(endpoint, { session })).status, 402, label + suffix);
    }
  }

  const legacy = await student(address("four-year-legacy"));
  const legacyPayment = await payment(null, legacy.id);
  const legacyEnds = new Date("2098-12-31T00:00:00Z");
  await db("payment_requests").where({ id: legacyPayment.id }).update({ status: "approved", reviewed_at: new Date() });
  await db("semester_access").insert({ user_id: legacy.id, payment_request_id: legacyPayment.id,
    starts_at: new Date("2026-01-01T00:00:00Z"), ends_at: legacyEnds });
  const sessionForLegacy = cookie(legacy);

  const row = await payment(null, account.id);
  await approvePayment(row);
  const guest = await payment(address("four-year-fresh"));
  const approved = await approvePayment(guest);
  assert.ok(approved.temporaryPassword);
  const pendingSetup = await auth.login(guest.guest_email, approved.temporaryPassword);
  const newPassword = "FixtureNewPaidPassword42!";
  assert.equal((await request("/api/users/me/password", {
    method: "PATCH", session: cookie(pendingSetup), body: { currentPassword: approved.temporaryPassword, newPassword },
  })).status, 200);
  const completed = await auth.login(guest.guest_email, newPassword);
  assert.equal(completed.must_change_password, false);

  const stream = t.mock.method(require("../src/services/driveService"), "streamFile", async (id, response) => {
    assert.ok(files.includes(id), "only seeded files may reach the synthetic stream");
    response.status(200).end("synthetic-preview");
  });
  for (const driveId of files) {
    const endpoint = "/api/drive/files/" + await appId(driveId);
    for (const paidSession of [sessionForLegacy, session, cookie(completed)]) {
      const preview = await request(endpoint + "/preview", { session: paidSession });
      assert.equal(preview.status, 200);
      assert.match(preview.headers.get("content-type"), /^application\/pdf/);
      assert.equal(await preview.text(), "synthetic-preview");
      assert.equal((await request(endpoint + "/download", { session: paidSession })).status, 403);
    }
  }
  assert.equal(stream.mock.callCount(), 12);
  assert.equal((await db("semester_access").where({ user_id: legacy.id }).first()).ends_at.toISOString(), legacyEnds.toISOString());
  assert.equal(await db("admin_activity").where({ action: "payment.bank_credit_confirmed", entity_id: legacyPayment.id }).first(), undefined);
});

function paymentProof(input) {
  const form = new FormData();
  for (const [key, value] of Object.entries(input)) form.set(key, value);
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  form.set("screenshot", new Blob([png], { type: "image/png" }), "proof.png");
  return request("/api/payments/guest/submit", { method: "POST", body: form });
}

test("guest can view UPI details before sharing identity, then submit email and proof once", async () => {
  const driveId = prefix + "-pdf";
  const resourceId = await appId(driveId);
  const rawQuote = await request("/api/payments/guest/checkout", { method: "POST", body: { driveId } });
  assert.equal(rawQuote.status, 400);
  const quote = await request("/api/payments/guest/checkout", { method: "POST", body: { driveId: resourceId } });
  assert.equal(quote.status, 201);
  assert.equal(quote.headers.get("cache-control"), "private, no-store");
  const { data } = await quote.json();
  assert.equal(data.amountRupees, 9);
  assert.equal(data.persisted, false);
  assert.equal(data.resourceId, resourceId);
  assert.equal(JSON.parse(Buffer.from(data.checkoutToken.split(".")[0], "base64url")).resource, resourceId);
  assert.equal(JSON.stringify(data).includes(driveId), false);
  assert.ok(data.qrDataUrl);
  assert.equal(await db("payment_requests").where({ payment_reference: data.paymentReference }).first(), undefined);

  const details = {
    driveId: resourceId,
    paymentReference: data.paymentReference,
    checkoutToken: data.checkoutToken,
    name: "Fixture Guest",
    email: address("pay-first").toUpperCase(),
  };
  assert.equal((await paymentProof({ ...details, utr: "", extra: "unexpected" })).status, 400);
  assert.equal(await db("payment_requests").where({ payment_reference: data.paymentReference }).first(), undefined);
  assert.equal((await paymentProof({ ...details, driveId: "wrong-resource" })).status, 400);
  assert.equal((await paymentProof({ ...details, email: "invalid" })).status, 400);
  const typo = await paymentProof({ ...details, email: " Fixture@GMAIL.CM " });
  assert.equal(typo.status, 400);
  assert.match((await typo.json()).message, /did you mean gmail\.com/i);
  assert.equal(await db("payment_requests").where({ payment_reference: data.paymentReference }).first(), undefined);

  const results = await Promise.all([paymentProof(details), paymentProof(details)]);
  assert.deepEqual(results.map((result) => result.status).sort(), [200, 409]);
  for (const result of results) assert.equal(result.headers.get("cache-control"), "private, no-store");
  const row = await db("payment_requests").where({ payment_reference: data.paymentReference }).first();
  paymentIds.push(row.id);
  assert.equal(row.guest_email, address("pay-first"));
  assert.equal(row.requested_drive_id, driveId);
  assert.equal(row.proof_size_bytes, 8);
  assert.equal(row.proof_filename, "payment-proof.png");
  assert.deepEqual(row.proof_bytes, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  assert.ok(row.submitted_at);
  assert.equal(row.status, "pending");
});

test("the legacy body-email checkout is rejected and writes no payment row", async () => {
  const email = address("legacy-checkout");
  const checkout = await request("/api/payments/guest/checkout", {
    method: "POST",
    body: { driveId: prefix + "-pdf", email, name: "Legacy guest checkout" },
  });
  assert.equal(checkout.status, 400);
  assert.equal(await db("payment_requests").where({ guest_email: email }).first(), undefined);
});

test("proof submission requires the signed checkout token for its own reference", async () => {
  const row = await payment(address("no-token"));
  await db("payment_requests").where({ id: row.id }).update({ submitted_at: null, proof_size_bytes: null, status: "pending" });
  const attempt = await paymentProof({ paymentReference: row.payment_reference, driveId: prefix + "-pdf", name: "No Token", email: address("no-token") });
  assert.equal(attempt.status, 400);
  const stored = await db("payment_requests").where({ id: row.id }).first();
  assert.equal(stored.submitted_at, null);
});

async function quoteAndSubmit(email, extra = {}) {
  const resourceId = await appId(prefix + "-pdf");
  const quote = await request("/api/payments/guest/checkout", { method: "POST", body: { driveId: resourceId } });
  const { data } = await quote.json();
  const result = await paymentProof({
    driveId: resourceId,
    paymentReference: data.paymentReference,
    checkoutToken: data.checkoutToken,
    name: "Cap Test",
    email,
    ...extra,
  });
  if (result.status === 200) {
    const row = await db("payment_requests").where({ payment_reference: data.paymentReference }).first();
    paymentIds.push(row.id);
  }
  return result;
}

test("guest submissions cap pending reviews per email, reject malformed or duplicate UTR references", async () => {
  const email = address("caps");
  assert.equal((await quoteAndSubmit(email, { utr: "BAD!REF" })).status, 400);
  assert.equal((await quoteAndSubmit(email, { utr: "ABC12345" })).status, 200);
  assert.equal((await quoteAndSubmit(email, { utr: "abc12345" })).status, 409, "UTR comparison is case-insensitive");
  assert.equal((await quoteAndSubmit(address("other-caps"), { utr: "ABC12345" })).status, 409);
  assert.equal((await quoteAndSubmit(email, { utr: "XYZ98765" })).status, 200);
  assert.equal((await quoteAndSubmit(email, { utr: "QRS55555" })).status, 409, "pending-review cap of two per email");

  const stored = await db("payment_requests").where({ guest_email: email }).orderBy("id");
  assert.equal(stored.length, 2);
  assert.deepEqual(stored.map((row) => row.utr), ["ABC12345", "XYZ98765"]);

  const rejected = stored[0];
  await payments.reject(admin, rejected.id, "Screenshot did not match");
  assert.equal((await quoteAndSubmit(address("reuse-after-reject"), { utr: "ABC12345" })).status, 200, "rejected references are released");
});

test("real login cookies isolate the student dashboard, payments and admin statistics", async () => {
  const learner = await student(address("session"));
  for (const user of [learner, admin]) {
    const password = "T9!" + randomUUID();
    await db("users").where({ id: user.id }).update({ password_hash: await bcrypt.hash(password, 10) });
    const login = await request("/api/auth/login", {
      method: "POST", body: { email: user.email, password },
    });
    assert.equal(login.status, 200, "login " + user.role);
    const session = login.headers.getSetCookie().find(value => value.startsWith("studykarle_token="))?.split(";")[0];
    assert.ok(session, "server must issue a session cookie");
    for (const path of ["/api/auth/me", "/api/admin/stats", ...(user === learner
      ? ["/api/saved", "/api/payments/access", "/api/payments/me"] : [])]) {
      const response = await request(path, { session });
      assert.equal(response.status, path === "/api/admin/stats" && user === learner ? 403 : 200, user.role + " " + path);
      assert.equal(response.headers.get("cdn-cache-control"), "no-store", path);
      assert.equal(response.headers.get("cloudflare-cdn-cache-control"), "no-store", path);
      if (path === "/api/auth/me") {
        const data = (await response.json()).data;
        assert.equal(String((data.user || data).id), String(user.id));
      }
    }
  }
});
