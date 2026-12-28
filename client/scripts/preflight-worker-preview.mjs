import assert from "node:assert/strict";

const origin = process.env.STUDYKARLE_FRONTEND_ORIGIN?.replace(/\/$/, "");
assert.ok(origin && /^https:\/\/[a-z0-9-]+\.nikusi099\.workers\.dev$/i.test(origin),
  "Set STUDYKARLE_FRONTEND_ORIGIN to the staging workers.dev origin");

async function get(path) {
  return fetch(origin + path, {
    redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(20000),
  });
}

for (const path of ["/", "/about/", "/features/", "/explore/", "/tools/aktu-subject-code-finder/"]) {
  const response = await get(path);
  assert.equal(response.status, 200, path);
  assert.match(response.headers.get("content-type") || "", /text\/html/i, path);
  console.log("Static route", path, response.status);
}

const robots = await get("/robots.txt");
assert.equal(robots.status, 200);
assert.match(await robots.text(), /Disallow: \/\n/);
const api = await get("/api/health");
assert.equal(api.status, 503);
assert.equal((await api.json()).error, "STAGING_BACKEND_NOT_CONFIGURED");
console.log("Staging robots and production isolation passed");
