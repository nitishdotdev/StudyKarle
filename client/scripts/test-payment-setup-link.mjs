import assert from "node:assert/strict";
import { test } from "node:test";
import { PAYMENT_SETUP_PATH, readPaymentSetupLink } from "../src/utils/paymentSetupLink.mjs";

const token = "a".repeat(64);
function fixture(pathname, hash) {
  const calls = [];
  const browser = {
    location: { pathname, hash },
    history: { state: { test: true }, replaceState: (...args) => calls.push(args) },
  };
  return { browser, calls };
}

test("first-time setup accepts only the opaque fragment and strips it from history", () => {
  const { browser, calls } = fixture(PAYMENT_SETUP_PATH, "#token=" + token);
  assert.equal(readPaymentSetupLink(browser), token);
  assert.deepEqual(calls, [[{ test: true }, "", PAYMENT_SETUP_PATH]]);
});

test("setup rejects malformed/nonmatching fragments and never touches other auth routes", () => {
  for (const fragment of ["#token=invalid", "#token=" + token + "&other=value"]) {
    const { browser, calls } = fixture(PAYMENT_SETUP_PATH, fragment);
    assert.equal(readPaymentSetupLink(browser), "");
    assert.equal(calls.length, 1);
  }

  const { browser, calls } = fixture("/auth/google/link", "#ticket=google");
  assert.equal(readPaymentSetupLink(browser), "");
  assert.deepEqual(calls, []);
});
