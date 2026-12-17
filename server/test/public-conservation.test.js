"use strict";
const assert = require("node:assert/strict");
const test = require("node:test");
const { createPublicMetadataCache } = require("../src/services/publicMetadataCache");
const { cloudinaryUrl, publicThumbnailUrl } = require("../src/services/publicThumbnailDelivery");

test("coalesces same catalog operation; retains successful results only until TTL", async () => {
  let now = 0;
  let calls = 0;
  const cache = createPublicMetadataCache({ now: () => now, ttl: 5 });
  const load = async () => ({ version: ++calls });
  const values = await Promise.all(Array.from({ length: 30 }, () => cache("folder:fixture", load)));
  assert.equal(calls, 1);
  assert.ok(values.every(value => value.version === 1));
  now = 6;
  assert.equal((await cache("folder:fixture", load)).version, 2);
  await assert.rejects(cache("missing", async () => { throw Error("missing"); }), /missing/);
  assert.equal((await cache("missing", load)).version, 3);
  // A successful file lookup may share an in-flight read, never a stale permission result.
  await Promise.all([cache("file:fixture", load, false), cache("file:fixture", load, false)]);
  assert.equal(calls, 4);
  assert.equal((await cache("file:fixture", load, false)).version, 5);
});

test("metadata cache applies both entry and byte bounds", async () => {
  let calls = 0;
  const load = () => ({ v: ++calls });
  const cache = createPublicMetadataCache({ maxEntries: 1, maxBytes: 12 });
  await cache("a", load);
  await cache("b", load);
  assert.equal((await cache("a", load)).v, 3);
  const oversized = () => ({ v: String(++calls).repeat(100) });
  assert.notDeepEqual(await cache("a:large", oversized), await cache("a:large", oversized));
});

test("CDN is fail-closed and addresses only versioned, approved StudyKarle WebP assets", () => {
  const files = { "fixture": { name: "original-art", version: "v123" } };
  assert.equal(publicThumbnailUrl("fixture"), null);
  assert.equal(cloudinaryUrl(files, "other", "safe"), null);
  assert.equal(cloudinaryUrl(files, "__proto__", "safe"), null);
  assert.equal(cloudinaryUrl(files, "fixture", "safe/../../raw"), null);
  assert.equal(cloudinaryUrl(files, "fixture", "safe"),
    "https://res.cloudinary.com/safe/image/upload/c_limit,w_320,h_420,q_75,f_webp/v123/studykarle/public-thumbnails/original-art.webp");
  assert.equal(cloudinaryUrl({ fixture: { name: "https://drive.google.com", version: "v123" } }, "fixture", "safe"), null);
});
