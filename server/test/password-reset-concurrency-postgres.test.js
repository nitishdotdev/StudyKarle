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
  const { token } = await newUserWithResetToken();
  await passwordResetService.resetPassword(token, "SequentialOne!123");
  await assert.rejects(
    passwordResetService.resetPassword(token, "SequentialTwo!123"),
    /invalid or expired/i
  );
});
