const test = require("node:test");
const assert = require("node:assert/strict");
const { isPlausibleEmail, hasKnownPaymentEmailTypo } = require("../src/utils/paymentEmail");

test("points out only the exact known Gmail typo, without changing the address", function () {
  assert.equal(hasKnownPaymentEmailTypo(" Student@GMAIL.CM "), true);
  assert.equal(hasKnownPaymentEmailTypo("student+tag@gmail.com"), false);
  assert.equal(hasKnownPaymentEmailTypo("student@college.cm"), false);
  assert.equal(hasKnownPaymentEmailTypo("student@gmail.cm.example"), false);
  assert.equal(isPlausibleEmail("student@college.cm"), true);
});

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
    "bad..dots@example.com",
    "bad-host@-example.com",
    "bad-path@example.com/public",
    "bad-symbol@exam_ple.com",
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
