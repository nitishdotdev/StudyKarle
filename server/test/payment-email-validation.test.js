const test = require("node:test");
const assert = require("node:assert/strict");
const { isPlausibleEmail } = require("../src/services/paymentService");

test("accepts ordinary student email addresses", function () {
  ["student@example.com", "a.b+c@college.ac.in", "x@y.z"].forEach(function (email) {
    assert.equal(isPlausibleEmail(email), true, email);
  });
});

test("rejects malformed addresses without backtracking-prone matching", function () {
  [
    "",
    "no-at-sign",
    "@example.com",
    "two@@example.com",
    "two@at@example.com",
    "missing-domain@",
    "dot-less@example",
    "empty-label@example..com",
    "space in@example.com",
    "trailing-dot@example.com.",
  ].forEach(function (email) {
    assert.equal(isPlausibleEmail(email), false, JSON.stringify(email));
  });
});

test("rejects oversized input before inspecting it", function () {
  const huge = "a".repeat(250) + "@" + "b".repeat(20) + ".com";
  assert.equal(huge.length > 254, true);
  assert.equal(isPlausibleEmail(huge), false);
});

test("long dotted domains are checked in linear time", function () {
  const started = Date.now();
  // Over the 254-character cap, so rejected before any pattern is applied.
  assert.equal(isPlausibleEmail("x@" + "!.".repeat(5000)), false);
  assert.ok(Date.now() - started < 1000, "validation should be linear");
});
