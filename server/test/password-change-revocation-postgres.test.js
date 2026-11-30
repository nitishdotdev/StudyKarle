const assert = require("node:assert/strict");
const { after, test } = require("node:test");
const { randomUUID } = require("node:crypto");
const bcrypt = require("bcryptjs");

if (process.env.DATABASE_URL || !/^studykarle_course_test_[a-z0-9_]+$/i.test(process.env.DB_NAME || "")) {
  throw new Error("Run against a dedicated studykarle_course_test_ database");
}
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "password_change_revocation_jwt_secret_tests_only";
process.env.CHECKOUT_SIGNING_SECRET = "password_change_revocation_checkout_secret_tests_only";

const db = require("../src/config/db");
const userModel = require("../src/models/userModel");
const authService = require("../src/services/authService");

const email = "pwchange-" + randomUUID() + "@example.com";
const OLD_PASSWORD = "OldPassword123!";
const NEW_PASSWORD = "NewPassword456!";
let userId;

after(async function () {
  if (userId) await db("users").where({ id: userId }).del();
  await db.destroy();
});

test("ordinary password change revokes other sessions by bumping token_version", async function () {
  const hash = await bcrypt.hash(OLD_PASSWORD, 4);
  const user = await userModel.create({ name: "Revocation Test", email, passwordHash: hash, role: "student" });
  userId = user.id;
  const before = (await userModel.findById(userId)).token_version || 0;

  const newVersion = await authService.changePassword(userId, OLD_PASSWORD, NEW_PASSWORD);

  const after = await userModel.findById(userId);
  assert.equal(newVersion, before + 1, "returned version must be the bumped version");
  assert.equal(after.token_version, before + 1, "stored version must be bumped so old cookies fail");
  assert.notEqual(newVersion, before, "old session token_version must no longer match");
  assert.equal(await bcrypt.compare(NEW_PASSWORD, after.password_hash), true);
});
