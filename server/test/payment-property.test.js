// Property-based checks for semester payment handling (fast-check, fixed seed).
// Invariants checked here only exercise existing behaviour; no payment code is changed.
//  - A checkout token verifies only for the exact reference and resource it was issued for.
//  - Any change to the token's decoded bytes invalidates the token (the signature binds
//    the content).
//  - The charged amount is ₹9 whatever the environment says.
// Known gap, recorded as todo: the base64url signature has non-canonical spellings that
// decode to the same bytes, so more than one string verifies. This sits in the payment
// area, so it is recorded and not changed here.

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "payment_property_jwt_secret_for_tests_only";
process.env.CSRF_SECRET = "payment_property_csrf_secret_for_tests_only";
process.env.OTP_SECRET = "payment_property_otp_secret_for_tests_only";
process.env.CHECKOUT_SIGNING_SECRET = "payment_property_checkout_secret_for_tests_only";
process.env.GUEST_CHECKOUT_TOKEN_TTL_MINUTES = "30";
process.env.PAYMENT_UPI_ID = "owner@upi";
process.env.PAYMENT_PAYEE_NAME = "StudyKarle";
process.env.PAYMENT_ACCESS_ENDS_AT = "2099-12-31T23:59:59.000Z";

const test = require("node:test");
const assert = require("node:assert/strict");
const fc = require("fast-check");

const SEED = 20261201;
const BASE64URL = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

const svc = require("../src/services/paymentService");
const paymentConfig = require("../src/config/paymentConfig");

// References and drive IDs: arbitrary printable text, including look-alikes of real values.
const textArb = fc.oneof(
  fc.string({ minLength: 1, maxLength: 40 }),
  fc.tuple(fc.constantFrom("SK-", "sk-", "drive-", "file-"), fc.array(fc.constantFrom(..."0123456789abcdef".split("")), { minLength: 1, maxLength: 16 }).map((a) => a.join(""))).map((t) => t[0] + t[1])
);

const uuidArb = fc.constantFrom("11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222");

test("a checkout token verifies only for the reference and resource it was issued for", function () {
  fc.assert(
    fc.property(textArb, uuidArb, textArb, uuidArb, (ref, drv, otherRef, otherDrv) => {
      const issued = svc.issueCheckoutToken(ref, drv);
      const same = svc.verifyCheckoutToken(issued.token, ref, drv);
      assert.equal(same.ok, true);
      assert.equal(same.payload.ref, ref);
      assert.equal(same.payload.resource, drv);
      if (otherRef !== ref) {
        assert.equal(svc.verifyCheckoutToken(issued.token, otherRef, drv).ok, false);
      }
      if (otherDrv !== drv) {
        assert.equal(svc.verifyCheckoutToken(issued.token, ref, otherDrv).ok, false);
      }
      return true;
    }),
    { seed: SEED, numRuns: 500 }
  );
});

test("changing the decoded token content always invalidates the token", function () {
  fc.assert(
    fc.property(textArb, uuidArb, fc.nat({ max: 10000 }), fc.constantFrom(...BASE64URL.split("")), (ref, drv, pos, replacement) => {
      const issued = svc.issueCheckoutToken(ref, drv);
      const [body, sig] = issued.token.split(".");
      // Mutate one character of the payload and keep the signature unchanged.
      const i = pos % body.length;
      const mutatedBody = body.slice(0, i) + replacement + body.slice(i + 1);
      if (mutatedBody === body) return true;
      const before = Buffer.from(body, "base64url").toString("hex");
      const after = Buffer.from(mutatedBody, "base64url").toString("hex");
      if (before === after) return true; // same decoded bytes: not a change of content
      const result = svc.verifyCheckoutToken(mutatedBody + "." + sig, ref, drv);
      return result.ok === false;
    }),
    { seed: SEED, numRuns: 1000 }
  );
});

test("the charged amount is ₹9 whatever the environment amount says", function () {
  fc.assert(
    fc.property(fc.string({ maxLength: 20 }), (override) => {
      process.env.PAYMENT_AMOUNT = override;
      process.env.PAYMENT_AMOUNT_RUPEES = override;
      const cfg = paymentConfig.getPaymentConfig();
      return cfg.amountRupees === 9 && cfg.amountFormatted === "9.00" && cfg.currency === "INR";
    }),
    { seed: SEED, numRuns: 500 }
  );
});

// Known gap, not fixed: a signature's final base64url character carries two padding bits,
// so up to three other characters decode to the same 32 bytes and verify. Recorded here
// as todo; the token grants no access on its own (it binds a reference to a resource).
test("the signature has one canonical spelling (known gap: todo)", { todo: "non-canonical base64url signature accepted; not fixed (payment area)" }, function () {
  const issued = svc.issueCheckoutToken("SK-0123456789ABCDEF", "11111111-1111-4111-8111-111111111111");
  const [body, sig] = issued.token.split(".");
  const sigBytes = Buffer.from(sig, "base64url");
  const alternates = BASE64URL.split("").filter((c) => c !== sig.slice(-1)).filter((c) => {
    const candidate = sig.slice(0, -1) + c;
    return Buffer.from(candidate, "base64url").equals(sigBytes);
  });
  assert.equal(alternates.length, 0, "alternate spellings of the signature: " + alternates.join(","));
});
