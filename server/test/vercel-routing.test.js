// Regression checks for client/vercel.json environment routing.
// Preview deployments must never reach the production Render backend.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const config = JSON.parse(
  fs.readFileSync(path.join(__dirname, "../../client/vercel.json"), "utf8")
);

const PROD_BACKEND_HOST = new URL(fs.readFileSync(path.join(__dirname, "../../client/scripts/production-origin.txt"), "utf8").trim()).hostname;
const STAGING_BACKEND_HOST = "studykarle-staging-backend.onrender.com";
const PRODUCTION_HOST = /^(www\.)?studykarle\.me$/;

// Compare parsed hostnames exactly, never string prefixes.
function backendHostOf(destination) {
  try {
    return new URL(destination).hostname;
  } catch (_) {
    return null;
  }
}

function hostCondition(rule) {
  return (rule.has || []).find((c) => c.type === "host");
}

function matchesHost(rule, host) {
  const condition = hostCondition(rule);
  if (!condition) return true;
  return new RegExp(condition.value).test(host);
}

const backendRewrites = config.rewrites.filter((r) => backendHostOf(r.destination) !== null);

test("production backend is reachable only for production hostnames", () => {
  const prodRules = backendRewrites.filter((r) => backendHostOf(r.destination) === PROD_BACKEND_HOST);
  assert.ok(prodRules.length >= 5, "expected production backend rewrites");
  for (const rule of prodRules) {
    assert.ok(hostCondition(rule), "unconditional production rewrite: " + rule.source);
    assert.equal(hostCondition(rule).value, "^(www\\.)?studykarle\\.me$", rule.source);
  }
});

test("production host pattern accepts only the apex and www hostnames", () => {
  const accepted = ["studykarle.me", "www.studykarle.me"];
  const rejected = [
    "studykarle-abc123.vercel.app",
    "www.studykarle.me.vercel.app",
    "evil.studykarle.me.attacker.example",
    "xstudykarle.me",
    "studykarle.me.example",
  ];
  for (const host of accepted) assert.ok(PRODUCTION_HOST.test(host), host);
  for (const host of rejected) assert.ok(!PRODUCTION_HOST.test(host), host);
});

test("no rewrite targets a nonexistent staging backend", () => {
  // Non-production hosts have no backend rewrite, so their API calls fail closed
  // instead of reaching production or an unprovisioned service.
  // Compare parsed hostnames exactly across every destination in the config.
  const destinations = [...config.rewrites, ...(config.redirects || [])].map((rule) => rule.destination);
  for (const destination of destinations) {
    assert.notEqual(backendHostOf(destination), STAGING_BACKEND_HOST, destination);
  }
});

test("a Preview hostname never reaches any backend", () => {
  const previewHost = "studykarle-git-feat-public-dashboard-team.vercel.app";
  for (const source of ["/api/auth/me", "/sitemap.xml", "/resource/abc/x"]) {
    const rule = config.rewrites.find(
      (r) =>
        backendHostOf(r.destination) !== null &&
        matchesHost(r, previewHost) &&
        new RegExp("^" + r.source.replace(/:[a-z]+\*?/g, "[^/]+").replace(/\(\.\*\)/g, ".*") + "$").test(source)
    );
    assert.equal(rule, undefined, "backend rewrite matched preview host for " + source);
  }
});

test("only the production backend is configured", () => {
  for (const rule of backendRewrites) {
    assert.equal(backendHostOf(rule.destination), PROD_BACKEND_HOST, rule.destination);
  }
});

test("apex hostname redirects permanently to www", () => {
  const redirect = config.redirects.find((r) => hostCondition(r) && hostCondition(r).value === "studykarle.me");
  assert.ok(redirect, "apex redirect missing");
  assert.equal(redirect.destination, "https://www.studykarle.me/:path*");
  assert.equal(redirect.permanent, true);
});

test("Vercel preview hostnames are marked noindex", () => {
  const rule = config.headers.find((h) => hostCondition(h) && matchesHost(h, "x-git-branch.vercel.app"));
  assert.ok(rule, "preview noindex rule missing");
  assert.ok(!matchesHost(rule, "www.studykarle.me"), "noindex must not apply to production");
  const header = rule.headers.find((h) => h.key === "X-Robots-Tag");
  assert.match(header.value, /noindex/);
});

test("authenticated dashboard, checkout and viewers send a noindex header", () => {
  for (const source of ["/dashboard", "/access/guest", "/drive/:path*", "/notes/:path*"]) {
    const rule = config.headers.find((header) => header.source === source);
    assert.deepEqual(rule?.headers, [{ key: "X-Robots-Tag", value: "noindex, nofollow" }], source);
  }
});

test("the retired guide has no Vercel rewrite or redirect", () => {
  const guide = "/aktu-study-guide";
  assert.ok(![...config.rewrites, ...config.redirects].some(({ source, destination }) =>
    source === guide || destination === guide || (source === "/:path*" && destination === "/index.html")));
});

test("public catalog rewrites match the catalog routes and search is excluded from indexing", () => {
  const publicCatalog = config.rewrites.filter(({ source }) =>
    source.startsWith("/explore/") || source.startsWith("/resource/"));
  assert.deepEqual(publicCatalog.map(({ source }) => source), [
    "/explore/f/:id/:slug",
    "/explore/search",
    "/explore/f/:id/:slug",
    "/resource/:id/:slug",
    "/resource/:id/:slug",
  ]);
  for (const source of ["/explore/f/:id/:slug", "/resource/:id/:slug"]) {
    const rewrites = publicCatalog.filter((rule) => rule.source === source);
    assert.equal(backendHostOf(rewrites[0].destination), PROD_BACKEND_HOST);
    assert.equal(rewrites[1].destination, "/index.html");
    assert.deepEqual(rewrites[1].missing, rewrites[0].has);
  }
  const header = config.headers.find(({ source }) => source.startsWith("/:path(explore/search|"));
  assert.deepEqual(header.headers, [{ key: "X-Robots-Tag", value: "noindex, nofollow" }]);
});

test("Cloudflare Worker has the six fixed-origin production route families and fails closed on drift", async () => {
  const { routes, workerFirstPaths } = await import("../../client/scripts/production-routes.mjs");
  const workerConfig = JSON.parse(fs.readFileSync(path.join(__dirname, "../../client/wrangler.jsonc"), "utf8"));
  assert.deepEqual(routes(workerConfig), workerConfig);
  assert.deepEqual(workerConfig.assets.run_worker_first, workerFirstPaths);
  const { backendPath } = await import("../../client/worker/index.mjs");
  for (const [source, destination] of [
    ["/api/auth/me", "/api/auth/me"],
    ["/sitemap.xml", "/seo/sitemap.xml"],
    ["/seo/sitemap.xml", "/seo/sitemap.xml"],
    ["/academic/year-1", "/seo/academic/year-1"],
    ["/explore/f/abc/folder", "/seo/folder/abc/folder"],
    ["/resource/abc/note", "/seo/resource/abc/note"],
  ]) assert.equal(backendPath(source), destination, source);
  assert.throws(() => routes(workerConfig, "https://api.studykarle.me.example"));
  const drifted = structuredClone(workerConfig);
  drifted.assets.run_worker_first.pop();
  assert.throws(() => routes(drifted));
});

test("release gate probes the configured backend and requires the complete contract", async () => {
  const { checkApi } = await import("../../client/scripts/check-api-contract.mjs");
  const { UUID_CACHE_VERSION } = await import("../../client/src/utils/recentResources.js");
  const probe = contract => async (url, options) => {
    assert.equal(url, "https://" + PROD_BACKEND_HOST + "/api/health");
    assert.equal(options.redirect, "error");
    return Response.json({ success: true, data: { status: "ok" } },
      { headers: { "X-StudyKarle-Contract": contract } });
  };
  await checkApi("/api", probe(UUID_CACHE_VERSION + ";checkout=3;uploads=1"));
  await assert.rejects(checkApi("/api", probe("old")), /contract mismatch/);
  await assert.rejects(checkApi("https://example.com/api", probe("old")), /Review/);
});
