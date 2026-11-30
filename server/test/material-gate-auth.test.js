const test = require("node:test");
const assert = require("node:assert/strict");

const gate = require("../src/services/materialGateService");

const note = {
  title: "kinematics.pdf",
  year_label: "Year 1",
  subject_name: "Physics",
  year_id: 1,
};

const driveNode = {
  name: "kinematics.pdf",
  kind: "file",
  path: "Year 1/Physics/kinematics.pdf",
  ancestors: [{ name: "Library" }, { name: "Year 1" }, { name: "Physics" }],
};

async function expectUnauthorized(promise) {
  await assert.rejects(promise, function (error) {
    assert.equal(error.statusCode, 401);
    return true;
  });
}

test("authorizeNote rejects a missing user with 401 instead of crashing", async function () {
  await expectUnauthorized(gate.authorizeNote(undefined, note));
  await expectUnauthorized(gate.authorizeNote(null, note));
});

test("authorizeDriveNode rejects a missing user with 401 instead of crashing", async function () {
  await expectUnauthorized(gate.authorizeDriveNode(undefined, driveNode));
  await expectUnauthorized(gate.authorizeDriveNode(null, driveNode));
});

test("assert helpers reject a missing user before any entitlement lookup", async function () {
  await expectUnauthorized(gate.assertNotePreview(null, note));
  await expectUnauthorized(gate.assertNoteDownload(null, note));
  await expectUnauthorized(gate.assertDrivePreview(null, driveNode));
  await expectUnauthorized(gate.assertDriveDownload(null, driveNode));
});

test("a user without an id is rejected with 401", async function () {
  await expectUnauthorized(gate.authorizeNote({ role: "student" }, note));
});

test("admins still bypass the entitlement lookup", async function () {
  const decision = await gate.authorizeNote({ id: 7, role: "admin" }, note);
  assert.equal(decision.canPreview, true);
  assert.equal(decision.canDownload, true);
  assert.equal(decision.bypassReason, "admin");
});
