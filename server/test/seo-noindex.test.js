// A non-production backend (SEO_INDEXABLE=false) must never publish indexable content.
const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "seo_noindex_test_secret";
process.env.SEO_INDEXABLE = "false";

const app = require("../src/app");
let listener;
let origin;

before(async () => {
  listener = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => listener.once("listening", resolve).once("error", reject));
  origin = "http://127.0.0.1:" + listener.address().port;
});

after(async () => {
  if (listener) await new Promise((resolve) => listener.close(resolve));
});

test("non-production sitemap is an empty urlset marked noindex", async () => {
  const response = await fetch(origin + "/seo/sitemap.xml");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("x-robots-tag"), "noindex, nofollow");
  const body = await response.text();
  assert.match(body, /<urlset[^>]*\/>|<urlset[^>]*>\s*<\/urlset>/);
  assert.ok(!body.includes("<url>"), "no URLs are published from a non-production backend");
});
