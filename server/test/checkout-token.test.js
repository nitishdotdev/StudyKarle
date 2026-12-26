const assert = require("node:assert/strict");
const { test } = require("node:test");

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "checkout_token_jwt_secret_for_tests_only";
process.env.CHECKOUT_SIGNING_SECRET = "checkout_token_signing_secret_for_tests_only";
process.env.GUEST_CHECKOUT_TOKEN_TTL_MINUTES = "30";

const svc = require("../src/services/paymentService");
const env = require("../src/config/env");

const REF = "SK-0123456789ABCDEF";
const DRIVE = "11111111-1111-4111-8111-111111111111";

test("issued token verifies for the same reference and resource", () => {
  const issued = svc.issueCheckoutToken(REF, DRIVE);
  const v = svc.verifyCheckoutToken(issued.token, REF, DRIVE);
  assert.equal(v.ok, true);
  assert.equal(v.payload.ref, REF);
  assert.equal(v.payload.v, 3);
  assert.equal(v.payload.resource, DRIVE);
  assert.equal(Object.hasOwn(v.payload, "drv"), false);
  assert.equal(v.payload.exp - v.payload.iat, 30 * 60 * 1000);
});

test("token is rejected for a different reference or resource", () => {
  const issued = svc.issueCheckoutToken(REF, DRIVE);
  assert.equal(svc.verifyCheckoutToken(issued.token, "SK-FFFFFFFFFFFFFFFF", DRIVE).reason, "mismatch");
  assert.equal(svc.verifyCheckoutToken(issued.token, REF, "other-file").reason, "mismatch");
});

test("expired token is rejected with reason expired but refreshable", () => {
  const past = Date.now() - 31 * 60 * 1000;
  const issued = svc.issueCheckoutToken(REF, DRIVE, past);
  assert.equal(svc.verifyCheckoutToken(issued.token, REF, DRIVE).reason, "expired");
  assert.equal(svc.verifyCheckoutToken(issued.token, REF, DRIVE, { forRefresh: true }).ok, true);
});

test("refresh refuses tokens older than the maximum refresh age", () => {
  const ancient = Date.now() - 8 * 24 * 60 * 60 * 1000;
  const issued = svc.issueCheckoutToken(REF, DRIVE, ancient);
  assert.equal(svc.verifyCheckoutToken(issued.token, REF, DRIVE, { forRefresh: true }).reason, "too_old");
});

test("tampered payload and forged signature are rejected", () => {
  const issued = svc.issueCheckoutToken(REF, DRIVE);
  const [body, sig] = issued.token.split(".");
  const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  payload.exp += 60 * 60 * 1000;
  const forged = Buffer.from(JSON.stringify(payload)).toString("base64url") + "." + sig;
  assert.equal(svc.verifyCheckoutToken(forged, REF, DRIVE).reason, "signature");
  assert.equal(svc.verifyCheckoutToken("abc.def", REF, DRIVE).reason, "malformed");
  assert.equal(svc.verifyCheckoutToken(undefined, REF, DRIVE).reason, "malformed");
});

test("token signed with JWT_SECRET is not accepted (independent signing key)", () => {
  const crypto = require("crypto");
  const payloadJson = JSON.stringify({ v: 2, ref: REF, drv: DRIVE, iat: Date.now(), exp: Date.now() + 60000 });
  const sig = crypto.createHmac("sha256", process.env.JWT_SECRET).update("studykarle-checkout-v2." + payloadJson).digest("base64url");
  const token = Buffer.from(payloadJson).toString("base64url") + "." + sig;
  assert.equal(svc.verifyCheckoutToken(token, REF, DRIVE).reason, "signature");
});

test("signing secret is independent of JWT_SECRET by default in development", () => {
  assert.notEqual(env.checkoutSigningSecret, env.jwtSecret);
});

test("TTL is bounded by configuration", () => {
  assert.equal(env.guestPayment.tokenTtlMinutes, 30);
});

test("refresh keeps the original issue time so the refresh window cannot be extended", () => {
  const originalIat = Date.now() - 8 * 24 * 60 * 60 * 1000;
  const refreshed = svc.issueCheckoutToken(REF, DRIVE, Date.now(), originalIat);
  const v = svc.verifyCheckoutToken(refreshed.token, REF, DRIVE, { forRefresh: true });
  assert.equal(v.ok, false);
  assert.equal(v.reason, "too_old");
  assert.equal(v.payload === undefined, true);
});

test("refresh within the window still issues a fresh expiry", () => {
  const originalIat = Date.now() - 60 * 1000;
  const now = Date.now();
  const refreshed = svc.issueCheckoutToken(REF, DRIVE, now, originalIat);
  const v = svc.verifyCheckoutToken(refreshed.token, REF, DRIVE, { forRefresh: true });
  assert.equal(v.ok, true);
  assert.equal(v.payload.iat, originalIat);
  assert.equal(v.payload.exp, now + 30 * 60 * 1000);
});

// Historical compatibility uses the old, independently signed fixture only.
test("already-issued version 2 checkout stays valid within its original window", () => {
  const crypto = require("node:crypto");
  const raw = "synthetic-storage-reference";
  const now = Date.now();
  const json = JSON.stringify({ v: 2, ref: REF, drv: raw, iat: now, exp: now + 60000 });
  const signature = crypto.createHmac("sha256", process.env.CHECKOUT_SIGNING_SECRET).update("studykarle-checkout-v2." + json).digest("base64url");
  const token = Buffer.from(json).toString("base64url") + "." + signature;
  assert.equal(svc.verifyCheckoutToken(token, REF, raw, { now }).ok, true);
  assert.equal(svc.verifyCheckoutToken(token, REF, DRIVE, { now }).ok, false);
  assert.throws(() => svc.issueCheckoutToken(REF, raw), TypeError);
});
