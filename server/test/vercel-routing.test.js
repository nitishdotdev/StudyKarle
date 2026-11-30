// Regression checks for client/vercel.json environment routing.
// Preview deployments must never reach the production Render backend.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const config = JSON.parse(
  fs.readFileSync(path.join(__dirname, "../../client/vercel.json"), "utf8")
);

const PROD_BACKEND = "https://studykarle-backend.onrender.com";
const STAGING_BACKEND = "https://studykarle-staging-backend.onrender.com";
const PRODUCTION_HOST = /^(www\.)?studykarle\.me$/;

function hostCondition(rule) {
  return (rule.has || []).find((c) => c.type === "host");
}

function matchesHost(rule, host) {
  const condition = hostCondition(rule);
  if (!condition) return true;
  return new RegExp(condition.value).test(host);
}

const backendRewrites = config.rewrites.filter(
  (r) => typeof r.destination === "string" && r.destination.startsWith("https://")
);

test("production backend is reachable only for production hostnames", () => {
  const prodRules = backendRewrites.filter((r) => r.destination.startsWith(PROD_BACKEND));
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

test("every production rewrite is followed by a staging fallback for the same source", () => {
  const prodRules = backendRewrites.filter((r) => r.destination.startsWith(PROD_BACKEND));
  for (const prod of prodRules) {
    const index = config.rewrites.indexOf(prod);
    const fallback = config.rewrites
      .slice(index + 1)
      .find((r) => r.source === prod.source && !hostCondition(r));
    assert.ok(fallback, "missing unconditional fallback for " + prod.source);
    assert.ok(
      fallback.destination.startsWith(STAGING_BACKEND),
      "fallback for " + prod.source + " must target staging, found " + fallback.destination
    );
  }
});

test("a Preview hostname resolves to the staging backend, never production", () => {
  const previewHost = "studykarle-git-feat-public-dashboard-team.vercel.app";
  for (const source of ["/api/auth/me", "/sitemap.xml", "/resource/abc/x"]) {
    const rule = config.rewrites.find(
      (r) =>
        typeof r.destination === "string" &&
        matchesHost(r, previewHost) &&
        new RegExp("^" + r.source.replace(/:[a-z]+\*?/g, "[^/]+").replace(/\(\.\*\)/g, ".*") + "$").test(source)
    );
    assert.ok(rule, "no rewrite for preview host and " + source);
    assert.ok(!rule.destination.startsWith(PROD_BACKEND), source + " routed to production");
  }
});

test("no backend destination other than the two known hosts is configured", () => {
  for (const rule of backendRewrites) {
    const ok = rule.destination.startsWith(PROD_BACKEND) || rule.destination.startsWith(STAGING_BACKEND);
    assert.ok(ok, "unexpected backend destination: " + rule.destination);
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
