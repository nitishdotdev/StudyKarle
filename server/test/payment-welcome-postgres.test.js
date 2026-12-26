const assert = require("node:assert/strict");
const { before, after, test } = require("node:test");
const { randomBytes, randomUUID, createHash } = require("node:crypto");
const bcrypt = require("bcryptjs");

if (process.env.DATABASE_URL || !/^studykarle_course_test_[a-z0-9_]+$/i.test(process.env.DB_NAME || "")) {
  throw new Error("Run only against a dedicated studykarle_course_test_ database");
}
Object.assign(process.env, {
  NODE_ENV: "test",
  JWT_SECRET: "payment_welcome_test_secret",
  PAYMENT_WELCOME_EMAIL_ENABLED: "true",
  PAYMENT_UPI_ID: "test@upi",
  PAYMENT_ACCESS_ENDS_AT: "2099-12-31T18:30:00Z",
  RESEND_API_KEY: "",
  PAYMENT_SETUP_RATE_LIMIT_MAX: "100",
});

const db = require("../src/config/db");
const bankConfirmation = { bankCreditConfirmed: true };
const approvePayment = row => payments.approve(admin, row.id, bankConfirmation);
const mailer = require("../src/services/emailService");
const payments = require("../src/services/paymentService");
const auth = require("../src/services/authService");
const sessions = require("../src/services/tokenService");
const app = require("../src/app");

const TABLE = "payment_welcome_deliveries";
const prefix = "welcome-" + randomUUID();
const mail = [];
let failNext = false;
let admin, listener, origin;
const ids = [];
const originalSend = mailer.sendEmail;
mailer.sendEmail = async (message) => {
  assert.ok(message.to.startsWith(prefix) && message.to.endsWith("@example.invalid"));
  const paymentId = Number(message.idempotencyKey.split("/")[2]);
  const committed = await db("payment_requests").where({ id: paymentId }).first();
  assert.equal(committed.status, "approved");
  assert.ok(await db("semester_access").where({ payment_request_id: paymentId }).first());
  mail.push(message);
  if (failNext) {
    failNext = false;
    throw new Error("Synthetic provider failure");
  }
  return { id: "mock-email" };
};

const address = (name) => prefix + "-" + name + "@example.invalid";
const cookie = (account) => "studykarle_token=" + sessions.signToken(account.id, account.token_version || 0);

async function student(name, role = "student") {
  const [user] = await db("users").insert({ name: "Synthetic Student", email: address(name), role }).returning("*");
  return user;
}

async function payment(name, user, status = "pending") {
  const [row] = await db("payment_requests").insert({
    user_id: user?.id || null,
    guest_email: user ? null : address(name),
    guest_name: "Synthetic Student",
    payment_reference: "SK-" + randomBytes(8).toString("hex").toUpperCase(),
    amount_rupees: 9,
    status,
    submitted_at: new Date(),
    proof_size_bytes: 10,
  }).returning("*");
  ids.push(row.id);
  return row;
}

async function request(path, { body, session, csrf = true, method = "POST" } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (session) headers.cookie = session;
  if (method === "POST" && csrf) {
    const issue = await fetch(origin + "/api/csrf-token");
    headers.cookie = [headers.cookie, issue.headers.get("set-cookie").split(";")[0]].filter(Boolean).join("; ");
    headers["X-Requested-With"] = "XMLHttpRequest";
    headers["X-CSRF-Token"] = (await issue.json()).data.csrfToken;
  }
  return fetch(origin + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}

const setupPath = "/api/auth/setup-password";
const retryPath = (id) => "/api/admin/payments/" + id + "/welcome-email/retry";
const password = "SyntheticOnly42";
const setupBody = (token) => ({ token, password, confirmPassword: password });

function linkFor(email) {
  const message = mail.findLast((entry) => entry.to === email);
  const link = new URL(message.text.match(/https:\/\/www\.studykarle\.me\/auth\/setup-password#[^\s]+/)[0]);
  return { message, link, token: new URLSearchParams(link.hash.slice(1)).get("token") };
}

before(async () => {
  admin = await student("admin", "admin");
  listener = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => listener.once("listening", resolve).once("error", reject));
  origin = "http://127.0.0.1:" + listener.address().port;
});

after(async () => {
  mailer.sendEmail = originalSend;
  if (listener) await new Promise((resolve) => listener.close(resolve));
  try {
    await db("semester_access").whereIn("payment_request_id", ids).del();
    await db("payment_requests").whereIn("id", ids).del();
    await db("pdf_activity").whereIn("user_id", db("users").select("id").whereLike("email", prefix + "%")).del();
    await db("users").whereLike("email", prefix + "%").del();
  } finally {
    await db.destroy();
  }
});

test("new approval commits once, sends one tracked welcome, uses a 12-hour fragment and no plaintext credential", async () => {
  const row = await payment("new");
  const started = Date.now();
  const results = await Promise.all([approvePayment(row), approvePayment(row)]);
  assert.equal(results.filter((result) => result.welcomeEmail?.status === "sent").length, 1);
  assert.ok(results.every((result) => result.temporaryPassword === null));
  assert.equal(mail.filter((message) => message.to === row.guest_email).length, 1);

  const delivery = await db(TABLE).where({ payment_id: row.id }).first();
  const { message, link, token } = linkFor(row.guest_email);
  assert.equal(link.origin, "https://www.studykarle.me");
  assert.equal(link.search, "");
  assert.match(token, /^[0-9a-f]{64}$/);
  assert.equal(message.subject, "Your StudyKarle access is ready 🎉");
  const approvedCopy = "Hi Synthetic,\n\nYour payment has been approved, and your StudyKarle access is now active!\n\nSet your password to log in and start exploring your study materials.\n\nSet Password: " + link.href + "\n\nThis one-time link is valid for 12 hours.\n\nFacing any issues? DM me on Instagram @nitishdotdev (https://www.instagram.com/nitishdotdev/) and I’ll personally help you out.\n\nHappy studying!\nNitish Kumar Singh\nFounder, StudyKarle";
  assert.equal(message.text, approvedCopy);
  const approvedHtml = [
    "<p>Hi Synthetic,</p><p>Your payment has been approved, and your StudyKarle access is now active!</p><p>Set your password to log in and start exploring your study materials.</p><p>",
    `<a href="${link.href}" style="display:inline-block;background:#2144a2;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none;font-weight:bold">Set Password</a>`,
    "</p><p>This one-time link is valid for 12 hours.</p>",
    "<p>Facing any issues? DM me on Instagram <a href=\"https://www.instagram.com/nitishdotdev/\">@nitishdotdev</a> and I’ll personally help you out.</p>",
    "<p>Happy studying!<br>Nitish Kumar Singh<br>Founder, StudyKarle</p>",
  ].join("");
  assert.equal(message.html, approvedHtml);
  assert.doesNotMatch(message.text, /\b\d{6}\b|temporary password/i);
  assert.match(delivery.nonce, /^v3:[A-Za-z0-9_-]{43}$/);
  assert.equal(delivery.token_hash, createHash("sha256").update(token).digest("hex"));
  assert.notEqual(delivery.nonce, token);
  assert.notEqual(delivery.token_hash, token);
  assert.ok(new Date(delivery.expires_at).getTime() >= started + 12 * 60 * 60 * 1000);
  assert.equal(new Date(delivery.expires_at) - new Date(delivery.last_attempt_at), 12 * 60 * 60 * 1000);
  const adminView = await payments.adminGet(row.id);
  assert.equal(adminView.welcomeEmail.status, "sent");
  assert.equal(adminView.canReissueCredentials, false);
  assert.doesNotMatch(JSON.stringify(adminView), new RegExp(token));

  const account = await db("users").where({ id: delivery.user_id }).first();
  assert.equal(account.must_change_password, true);
  assert.equal((await request(setupPath, { method: "GET" })).status, 404);
  assert.equal((await request(setupPath, { body: setupBody(token), csrf: false })).status, 403);
  assert.equal((await request(setupPath, { body: { ...setupBody(token), confirmPassword: "wrong" } })).status, 400);
  assert.equal((await db(TABLE).where({ payment_id: row.id }).first()).consumed_at, null);

  const events = () => db("pdf_activity").where({ user_id: account.id }).orderBy("id");
  assert.equal((await events()).length, 0);
  const replies = await Promise.all([request(setupPath, { body: setupBody(token) }), request(setupPath, { body: setupBody(token) })]);
  assert.deepEqual(replies.map((response) => response.status).sort(), [200, 400]);
  for (const response of replies) {
    assert.match(response.headers.get("cache-control"), /no-store/);
    assert.doesNotMatch(await response.text(), new RegExp(token));
  }
  const afterUse = await db(TABLE).where({ payment_id: row.id }).first();
  assert.ok(afterUse.consumed_at);
  assert.equal(afterUse.token_hash, null);
  assert.equal(afterUse.nonce, null);
  const [event] = await events();
  assert.equal((await events()).length, 1);
  assert.equal(event.activity_type, "welcome_password_set");
  assert.equal(event.pdf_id, null);
  assert.equal(event.pdf_name, null);
  assert.equal(event.resource_type, null);
  assert.ok(!JSON.stringify(event).includes(token));
  assert.ok(!JSON.stringify(event).includes(password));
  assert.ok(!JSON.stringify(event).includes(row.guest_email));
  const feed = await request("/api/admin/pdf-activity", { method: "GET", session: cookie(admin) });
  assert.equal(feed.status, 200);
  const entry = (await feed.json()).data.find(item => item.id === event.id);
  assert.equal(entry.userName, row.guest_name);
  assert.equal(entry.userEmail, null);
  assert.ok(entry.createdAt);

  const login = await request("/api/auth/login", { body: { email: row.guest_email, password } });
  assert.equal(login.status, 200);
  assert.deepEqual((await events()).map(item => item.activity_type), ["welcome_password_set", "user_login"]);
  const loggedIn = await auth.login(row.guest_email, password);
  assert.equal(loggedIn.must_change_password, false);
  assert.equal(loggedIn.token_version, account.token_version + 1);
});

test("existing accounts keep credentials; historical approvals and rejected payments create no outbox", async () => {
  const user = await student("existing");
  const hash = await bcrypt.hash("CurrentFixture42", 4);
  await db("users").where({ id: user.id }).update({ password_hash: hash });
  const row = await payment("existing", user);
  const result = await approvePayment(row);
  assert.equal(result.welcomeEmail.status, "sent");
  const message = mail.find((entry) => entry.to === user.email);
  assert.match(message.text, /https:\/\/www\.studykarle\.me\/login/);
  assert.doesNotMatch(message.text, /setup-password|OTP/);
  assert.equal((await db("users").where({ id: user.id }).first()).password_hash, hash);

  const old = await payment("legacy", user, "approved");
  await approvePayment(old);
  const rejected = await payment("reject");
  await payments.reject(admin, rejected.id, "Synthetic");
  assert.equal(await db(TABLE).where({ payment_id: old.id }).first(), undefined);
  assert.equal(await db(TABLE).where({ payment_id: rejected.id }).first(), undefined);
  // A typo recorded before checkout validation was added is not silently
  // corrected or sent a welcome link merely because payment is approved.
  const legacyTypo = await payment("legacy-typo");
  const typoAddress = prefix + "-legacy@gmail.cm";
  await db("payment_requests").where({ id: legacyTypo.id }).update({ guest_email: typoAddress });
  const typoApproval = await approvePayment(legacyTypo);
  assert.equal(typoApproval.payment.status, "approved");
  assert.equal(typoApproval.welcomeEmail, null);
  assert.equal(await db(TABLE).where({ payment_id: legacyTypo.id }).first(), undefined);
  assert.equal(mail.some((message) => message.to === typoAddress), false);
});

test("email failure preserves payment; retry is admin-only and uses the same provider key and link", async () => {
  const row = await payment("retry");
  failNext = true;
  const result = await approvePayment(row);
  assert.equal(result.payment.status, "approved");
  assert.equal(result.welcomeEmail.status, "failed");
  const account = await db("users").where({ id: result.payment.user_id }).first();
  const original = linkFor(row.guest_email);
  await db(TABLE).where({ payment_id: row.id }).update({ last_attempt_at: new Date(0) });
  assert.equal((await request(retryPath(row.id), { body: {} })).status, 401);
  assert.equal((await request(retryPath(row.id), { session: cookie(await student("not-admin")), body: {} })).status, 403);
  const replies = await Promise.all([
    request(retryPath(row.id), { session: cookie(admin), body: {} }),
    request(retryPath(row.id), { session: cookie(admin), body: {} }),
  ]);
  assert.deepEqual(replies.map((response) => response.status), [200, 200]);
  assert.equal(mail.filter((message) => message.to === row.guest_email).length, 2);
  const retry = linkFor(row.guest_email);
  assert.equal(retry.message.idempotencyKey, original.message.idempotencyKey);
  assert.ok(retry.message.text === original.message.text);
  assert.ok(retry.message.html === original.message.html);
  assert.equal(retry.token, original.token);
  assert.equal((await db(TABLE).where({ payment_id: row.id }).first()).status, "sent");
  assert.equal((await db("users").where({ id: account.id }).first()).password_hash, account.password_hash);
  assert.equal((await db("semester_access").where({ payment_request_id: row.id })).length, 1);
});

test("expired invitation and rotated account credentials cannot set a password", async () => {
  const expired = await payment("expired");
  const rotated = await payment("rotated");
  await approvePayment(expired);
  const rotatedApproved = await approvePayment(rotated);
  await db(TABLE).where({ payment_id: expired.id }).update({ expires_at: new Date(0) });
  await db("users").where({ id: rotatedApproved.payment.user_id }).increment("token_version");
  for (const row of [expired, rotated]) {
    assert.equal((await request(setupPath, { body: setupBody(linkFor(row.guest_email).token) })).status, 400);
    const delivery = await db(TABLE).where({ payment_id: row.id }).first();
    assert.equal(delivery.consumed_at, null);
    assert.equal((await db("pdf_activity").where({ user_id: delivery.user_id })).length, 0);
  }
});

test("a rolled-back setup creates no event, and activity failure cannot undo a successful setup", async (t) => {
  const row = await payment("retry-activity");
  const { payment: approved } = await approvePayment(row);
  const body = setupBody(linkFor(row.guest_email).token);
  const events = () => db("pdf_activity").where({ user_id: approved.user_id });
  const rollback = t.mock.method(require("../src/services/otpService"), "invalidatePasswordResetOtps", async () => {
    throw new Error("synthetic rollback");
  });
  assert.equal((await request(setupPath, { body })).status, 503);
  assert.equal((await events()).length, 0);
  assert.equal((await db(TABLE).where({ payment_id: row.id }).first()).consumed_at, null);
  rollback.mock.restore();

  let committed = false;
  t.mock.method(require("../src/models/pdfActivityModel"), "record", async () => {
    const saved = await db(TABLE).where({ payment_id: row.id }).first();
    committed = !!saved.consumed_at;
    throw new Error("synthetic dashboard failure");
  });
  assert.equal((await request(setupPath, { body })).status, 200);
  assert.ok(committed);
  assert.equal((await events()).length, 0);
  assert.equal((await auth.login(row.guest_email, password)).must_change_password, false);
  assert.equal((await request(setupPath, { body })).status, 400);
});

test("setup greeting uses only a safe first name or neutral fallback", async () => {
  for (const [key, name, text, html] of [
    ["apostrophe", "D'Souza Kumar", "Hi D'Souza,", "Hi D&#39;Souza,"],
    ["unicode", "आर्या सिंह", "Hi आर्या,", "Hi आर्या,"],
    ["markup", "<b>Test</b> Student", "Hi,", "Hi,"],
    ["address", "someone@example.invalid", "Hi,", "Hi,"],
  ]) {
    const row = await payment(key);
    await db("payment_requests").where({ id: row.id }).update({ guest_name: name });
    await approvePayment(row);
    const { message } = linkFor(row.guest_email);
    assert.ok(message.text.startsWith(text + "\n\n"));
    assert.ok(message.html.startsWith("<p>" + html + "</p>"));
    assert.ok(!message.html.includes(name));
    assert.ok(!message.text.includes(name));
  }
});

test("retry keeps previously issued setup links and provider payload valid", async () => {
  const row = await payment("previous-template");
  failNext = true;
  await approvePayment(row);
  const nonce = randomBytes(32).toString("hex");
  const { sha256, hmacSha256 } = require("../src/utils/cryptoHash");
  const token = hmacSha256("payment-welcome/v1:" + nonce, require("../src/config/env").otpSecret);
  await db(TABLE).where({ payment_id: row.id }).update({
    nonce, token_hash: sha256(token), last_attempt_at: new Date(0),
  });
  await require("../src/services/paymentWelcomeService").deliver(row.id);
  const retry = linkFor(row.guest_email);
  assert.ok(retry.token === token);
  assert.equal(retry.message.subject, "Welcome to StudyKarle! Set up your password");
  assert.match(retry.message.text, /Set up my password:/);
  assert.equal(retry.message.idempotencyKey, "payment-welcome/v1/" + row.id + "/" + sha256(nonce));
  assert.equal((await request(setupPath, { body: setupBody(token) })).status, 200);
});
