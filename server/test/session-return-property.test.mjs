// Property-based checks for post-login return paths (fast-check, fixed seed).
// Invariant: only same-origin, in-app paths are ever stored, read back or placed in an
// auth redirect query. Open redirects, protocol-relative URLs and auth routes are never
// accepted, whatever the input string.

import test from "node:test";
import assert from "node:assert/strict";
import fc from "fast-check";
import {
  isSafeReturnPath,
  saveReturnTo,
  readReturnTo,
  authReturnQuery,
} from "../../client/src/utils/sessionReturn.js";

const SEED = 20261201;
const ORIGIN = "https://studykarle.me";
const AUTH_ROUTE = /^\/(login|signup|forgot-password|auth)(?:\/|$)/i;

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
    size: () => map.size,
  };
}

// Strings that look like paths: they start with "/" often and mix in the characters
// that matter for redirects.
const SEGMENT_CHARS = ["a", "z", "/", "\\", ":", ".", "%", "?", "#", " ", "\t", "\u0001", "@", "é"];
const pathLikeArb = fc
  .array(fc.constantFrom(...SEGMENT_CHARS), { minLength: 0, maxLength: 24 })
  .map((chars) => chars.join(""))
  .map((tail) => (tail.length % 3 === 0 ? tail : "/" + tail));

const schemeArb = fc.constantFrom(
  "http://evil.example",
  "https://evil.example",
  "//evil.example",
  "/\\evil.example",
  "javascript:alert(1)",
  "data:text/html,x",
  "\t//evil.example",
  "/%2F%2Fevil.example",
  "/login",
  "/signup?next=/x",
  "/auth/callback",
  "/forgot-password"
);

const inputArb = fc.oneof(
  { weight: 3, arbitrary: pathLikeArb },
  { weight: 1, arbitrary: schemeArb },
  { weight: 1, arbitrary: fc.string() }
);

test("an accepted return path is a same-origin, non-auth, control-free in-app path", function () {
  fc.assert(
    fc.property(inputArb, (value) => {
      if (!isSafeReturnPath(value)) return true;
      assert.equal(typeof value, "string");
      assert.ok(value.startsWith("/"), "must start with a single slash");
      assert.ok(!value.startsWith("//"), "must not be protocol-relative");
      assert.ok(!value.includes("\\"), "must not contain a backslash");
      assert.ok(!/[\u0000-\u001f\u007f]/.test(value), "must not contain control characters");
      const target = new URL(value, ORIGIN);
      assert.equal(target.origin, ORIGIN, "must stay on the StudyKarle origin");
      assert.ok(!AUTH_ROUTE.test(target.pathname), "must not point at an auth route");
      return true;
    }),
    { seed: SEED, numRuns: 3000 }
  );
});

test("save and read round-trip only accepted paths and never store unsafe ones", function () {
  fc.assert(
    fc.property(inputArb, (value) => {
      const storage = memoryStorage();
      const saved = saveReturnTo(value, { storage });
      if (!isSafeReturnPath(value)) {
        assert.equal(saved, false);
        assert.equal(storage.size(), 0, "an unsafe path must not be written");
        assert.equal(readReturnTo({ storage }), "");
        return true;
      }
      assert.equal(saved, true);
      assert.equal(readReturnTo({ storage }), value);
      return true;
    }),
    { seed: SEED, numRuns: 3000 }
  );
});

test("auth redirect queries carry a return path only when it is safe", function () {
  fc.assert(
    fc.property(inputArb, (value) => {
      const query = authReturnQuery(value);
      if (!isSafeReturnPath(value)) {
        assert.equal(query, "");
        return true;
      }
      const params = new URLSearchParams(query);
      assert.equal(params.get("returnTo"), value);
      return true;
    }),
    { seed: SEED, numRuns: 3000 }
  );
});

test("values read from storage are revalidated before use", function () {
  fc.assert(
    fc.property(inputArb, (value) => {
      const storage = memoryStorage();
      storage.setItem("studykarle:returnTo", value);
      const read = readReturnTo({ storage });
      assert.ok(read === "" || isSafeReturnPath(read));
      return true;
    }),
    { seed: SEED, numRuns: 3000 }
  );
});
