// Regression for I-016: a password-reset token must be consumable exactly once,
// even when two requests use it at the same time. Runs against a dedicated
// PostgreSQL test database (DB_NAME must be studykarle_course_test_*).

if (process.env.DATABASE_URL || !/^studykarle_course_test_[a-z0-9_]+$/i.test(process.env.DB_NAME || "")) {
  throw new Error("Run against a dedicated studykarle_course_test_ database");
}
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "password_reset_concurrency_jwt_secret_tests_only";
process.env.CHECKOUT_SIGNING_SECRET = "password_reset_concurrency_checkout_secret_tests_only";

const assert = require("node:assert/strict");
const { after, test } = require("node:test");
const { randomUUID } = require("node:crypto");
const bcrypt = require("bcryptjs");

const db = require("../src/config/db");
const userModel = require("../src/models/userModel");
const resetAuthModel = require("../src/models/passwordResetAuthorizationModel");
const passwordResetService = require("../src/services/passwordResetService");
const { hmacSha256, randomToken } = require("../src/utils/cryptoHash");

const ROUNDS = 15;
const userIds = [];

after(async function () {
  if (userIds.length) {
    await db("pdf_activity").whereIn("user_id", userIds).del();
    await db("password_reset_authorizations").whereIn("user_id", userIds).del();
    await db("users").whereIn("id", userIds).del();
  }
  await db.destroy();
});

async function newUserWithResetToken() {
  const email = "reset-race-" + randomUUID() + "@example.com";
  const user = await userModel.create({
    name: "Reset Race Test",
    email,
    passwordHash: await bcrypt.hash("OldPassword123!", 4),
    role: "student",
  });
  userIds.push(user.id);
  const token = randomToken(32);
  await resetAuthModel.create({
    userId: user.id,
    tokenHash: hmacSha256("reset:" + token),
    expiresAt: new Date(Date.now() + 10 * 60 * 1000),
  });
  return { user, token };
}

test("two concurrent resets with the same token: exactly one succeeds", async function () {
  for (let round = 0; round < ROUNDS; round++) {
    const { user, token } = await newUserWithResetToken();
    const before = (await userModel.findById(user.id)).token_version || 0;

    const results = await Promise.allSettled([
      passwordResetService.resetPassword(token, "RaceAlpha" + round + "!aa"),
      passwordResetService.resetPassword(token, "RaceBravo" + round + "!bb"),
    ]);

    const won = results.filter((r) => r.status === "fulfilled");
    const lost = results.filter((r) => r.status === "rejected");
    assert.equal(won.length, 1, "round " + round + ": token consumed " + won.length + " times");
    assert.equal(lost.length, 1, "round " + round + ": the losing request must be rejected");
    assert.match(lost[0].reason.message, /invalid or expired/i);

    const after = await userModel.findById(user.id);
    assert.equal(after.token_version, before + 1, "round " + round + ": session revoked exactly once");
    const winnerPassword = ["RaceAlpha" + round + "!aa", "RaceBravo" + round + "!bb"][
      results[0].status === "fulfilled" ? 0 : 1
    ];
    assert.equal(await bcrypt.compare(winnerPassword, after.password_hash), true, "password matches the winner");
  }
});

test("a consumed token cannot be used again sequentially", async function () {
  const { user, token } = await newUserWithResetToken();
  await passwordResetService.resetPassword(token, "SequentialOne!123");
  assert.equal((await db("pdf_activity").where({ user_id: user.id })).length, 0);
  await assert.rejects(
    passwordResetService.resetPassword(token, "SequentialTwo!123"),
    /invalid or expired/i
  );
});

test("a late database failure rolls back a temporary-password reset and allows retry", async function (t) {
  const { user, token } = await newUserWithResetToken();
  const before = await userModel.setTemporaryPassword(
    user.id, user.password_hash, new Date(Date.now() + 600000)
  );
  const remaining = await resetAuthModel.create({
    userId: user.id,
    tokenHash: hmacSha256("reset:" + randomToken(32)),
    expiresAt: new Date(Date.now() + 600000),
  });
  const otp = await db("otp_verifications").insert({
    email: user.email,
    purpose: "password_reset",
    otp: hmacSha256("test reset code"),
    expires_at: new Date(Date.now() + 600000),
  }).returning("id").then((rows) => rows[0]);

  let sent = 0;
  t.mock.method(require("../src/services/emailService"), "sendEmail", async ({ to }) => {
    assert.equal(to, user.email);
    // This independent connection must see the committed password and invalidations.
    const current = await userModel.findById(user.id);
    assert.equal(current.token_version, before.token_version + 1);
    assert.equal(current.must_change_password, false);
    assert.equal(await db("password_reset_authorizations")
      .where({ user_id: user.id }).whereNull("consumed_at").first(), undefined);
    assert.ok((await db("otp_verifications").where({ id: otp.id }).first()).consumed_at);
    sent += 1;
  });

  try {
    await db.raw(`
      CREATE FUNCTION test_fail_reset_otp_invalidation() RETURNS trigger LANGUAGE plpgsql AS
      $$ BEGIN RAISE EXCEPTION 'test reset OTP invalidation failure'; END; $$;
      CREATE TRIGGER test_fail_reset_otp_invalidation BEFORE UPDATE OF consumed_at
      ON otp_verifications FOR EACH ROW EXECUTE FUNCTION test_fail_reset_otp_invalidation();
    `);
    try {
      await assert.rejects(
        passwordResetService.resetPassword(token, "RollbackThenRetry!123"),
        /test reset OTP invalidation failure/
      );
    } finally {
      await db.raw("DROP TRIGGER test_fail_reset_otp_invalidation ON otp_verifications");
      await db.raw("DROP FUNCTION test_fail_reset_otp_invalidation()");
    }

    const rolledBack = await userModel.findById(user.id);
    assert.equal(rolledBack.password_hash, before.password_hash);
    assert.equal(rolledBack.token_version, before.token_version);
    assert.equal(rolledBack.must_change_password, true);
    assert.deepEqual(rolledBack.temporary_password_expires_at, before.temporary_password_expires_at);
    assert.ok(await resetAuthModel.findValidByHash(hmacSha256("reset:" + token)));
    assert.ok(await resetAuthModel.findValidByHash(remaining.token_hash));
    assert.equal((await db("otp_verifications").where({ id: otp.id }).first()).consumed_at, null);
    assert.equal(sent, 0);
    assert.equal((await db("pdf_activity").where({ user_id: user.id })).length, 0);

    await passwordResetService.resetPassword(token, "RollbackThenRetry!123");
    const updated = await userModel.findById(user.id);
    assert.equal(await bcrypt.compare("RollbackThenRetry!123", updated.password_hash), true);
    assert.equal(updated.temporary_password_expires_at, null);
    assert.equal(sent, 1);
    const events = await db("pdf_activity").where({ user_id: user.id });
    assert.deepEqual(events.map(event => event.activity_type), ["first_password_set"]);
  } finally {
    await db("otp_verifications").where({ id: otp.id }).del();
  }
});

test("concurrent reset requests coalesce per account without suppressing logins or exposing email", async () => {
  const activity = require("../src/services/pdfActivityService");
  const { user } = await newUserWithResetToken();
  const { user: other } = await newUserWithResetToken();
  const ids = [user.id, other.id];
  try {
    await db("users").where({ id: other.id }).update({ name: other.email });
    const results = await Promise.all([
      activity.recordPasswordResetRequest(user.id),
      activity.recordPasswordResetRequest(user.id),
      activity.recordPasswordResetRequest(other.id),
      activity.recordLogin(user.id),
    ]);
    assert.equal(results.filter(Boolean).length, 3);
    const rows = (await activity.recent(20)).filter(row => ids.includes(row.userId));
    assert.equal(rows.length, 3);
    const requests = rows.filter(row => row.activityType === "password_reset_requested");
    assert.deepEqual(new Set(requests.map(row => row.userId)), new Set(ids));
    assert.equal(requests.find(row => row.userId === user.id).userName, user.name);
    assert.equal(requests.find(row => row.userId === other.id).userName, null);
    assert.ok(requests.every(row => row.userEmail === null && row.pdfId === null && row.pdfName === null));
    assert.equal(rows.find(row => row.activityType === "user_login").userEmail, user.email);
    await db("pdf_activity").where({ user_id: user.id, activity_type: "password_reset_requested" })
      .update({ created_at: new Date(Date.now() - 120000) });
    assert.equal(await activity.recordPasswordResetRequest(user.id), true);
  } finally {
    await db("pdf_activity").whereIn("user_id", ids).del();
  }
});
