import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import worker, { backendPath } from "./index.mjs";

test("only the six intended rewrite families map to the fixed Render origin", () => {
  assert.equal(backendPath("/api"), "/api");
  assert.equal(backendPath("/api/auth/login"), "/api/auth/login");
  assert.equal(backendPath("/sitemap.xml"), "/seo/sitemap.xml");
  assert.equal(backendPath("/seo/sitemap.xml"), "/seo/sitemap.xml");
  assert.equal(backendPath("/academic/year-1"), "/seo/academic/year-1");
  assert.equal(backendPath("/explore/f/id-1/my-folder"), "/seo/folder/id-1/my-folder");
  assert.equal(backendPath("/resource/id-2/my-note"), "/seo/resource/id-2/my-note");
  for (const path of ["/apiary", "/academic/a/b", "/explore/f/id", "/resource/id/slug/extra", "//evil.test/api"]) {
    assert.equal(backendPath(path), null, path);
  }
});

test("proxy preserves query, method, body, cookies and range while stripping spoofed forwarding headers", async () => {
  const previous = globalThis.fetch;
  let seen;
  globalThis.fetch = async (request) => {
    seen = request;
    const headers = new Headers({ "content-type": "application/pdf", "content-range": "bytes 0-2/3" });
    headers.append("set-cookie", "studykarle_token=a; HttpOnly; Secure; SameSite=None; Partitioned");
    headers.append("set-cookie", "csrf=b; Secure; SameSite=None");
    return new Response("PDF", { status: 206, headers });
  };
  try {
    const request = new Request("https://www.studykarle.me/api/drive/files/file-1/preview?download=0", {
      method: "POST",
      headers: {
        "content-type": "application/json", range: "bytes=0-2", authorization: "Bearer test",
        "x-forwarded-host": "attacker.invalid", "x-forwarded-for": "127.0.0.1",
        "cf-connecting-ip": "203.0.113.4",
      },
      body: JSON.stringify({ sample: true }),
    });
    const response = await worker.fetch(request, { ASSETS: { fetch: () => assert.fail("asset fallback") } });
    assert.equal(seen.url, "https://studykarle-backend-4ppc.onrender.com/api/drive/files/file-1/preview?download=0");
    assert.equal(seen.method, "POST");
    assert.equal(seen.headers.get("range"), "bytes=0-2");
    assert.equal(seen.headers.get("authorization"), "Bearer test");
    assert.equal(seen.headers.get("x-forwarded-host"), "www.studykarle.me");
    assert.equal(seen.headers.get("x-forwarded-for"), "203.0.113.4");
    assert.equal((await seen.text()), JSON.stringify({ sample: true }));
    assert.equal(response.status, 206);
    assert.equal(response.headers.get("content-range"), "bytes 0-2/3");
    assert.equal(response.headers.get("content-type"), "application/pdf");
    assert.equal(response.headers.getSetCookie().length, 2);
    assert.match(response.headers.get("cache-control"), /private, no-store/);
    assert.equal(await response.text(), "PDF");
  } finally {
    globalThis.fetch = previous;
  }
});

test("unmapped requests go straight to static assets without an upstream fetch", async () => {
  const marker = new Response("static route");
  const response = await worker.fetch(new Request("https://www.studykarle.me/about/"), {
    ASSETS: { fetch: async (request) => {
      assert.equal(new URL(request.url).pathname, "/about/");
      return marker;
    } },
  });
  assert.equal(await response.text(), "static route");
  assert.equal(response.headers.get("x-robots-tag"), null);
});

test("private pages and workers.dev caching/robots policies are declared for static assets", async () => {
  const headers = readFileSync(new URL("../public/_headers", import.meta.url), "utf8");
  assert.ok(headers.startsWith("/*\n"));
  assert.match(headers, /X-Content-Type-Options: nosniff\s+Referrer-Policy: strict-origin-when-cross-origin/);
  assert.equal(readFileSync(new URL("../dist/_headers", import.meta.url), "utf8"), headers);
  for (const path of ["/explore/search", "/login", "/auth/*", "/dashboard", "/drive/*", "/notes/*", "/access", "/admin/*"]) {
    assert.ok(headers.includes(path + "\n"), path);
  }
  assert.match(headers, /\/auth\/setup-password\s+Cache-Control: private, no-store\s+Referrer-Policy: no-referrer/);
  assert.match(headers, /https:\/\/:version\.:subdomain\.workers\.dev\/\*\s+X-Robots-Tag: noindex, nofollow/);
  const robots = await worker.fetch(new Request("https://studykarle-frontend-staging.nikusi099.workers.dev/robots.txt"), {
    ASSETS: { fetch: () => assert.fail("staging robots should not fall through") },
  });
  assert.match(await robots.text(), /Disallow: \/\n/);
});

test("an upstream network failure is non-cacheable and returns a bounded 502", async () => {
  const previous = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("unavailable"); };
  try {
    const response = await worker.fetch(new Request("https://www.studykarle.me/api/health"), {
      ASSETS: { fetch: () => assert.fail("asset fallback") },
    });
    assert.equal(response.status, 502);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal((await response.json()).error, "UPSTREAM_UNAVAILABLE");
  } finally {
    globalThis.fetch = previous;
  }
});

test("staging never forwards application, SEO or payment requests to production", async () => {
  const previous = globalThis.fetch;
  globalThis.fetch = async () => assert.fail("staging must not call the production backend");
  try {
    for (const pathname of ["/api/auth/login", "/api/payments/checkout", "/sitemap.xml", "/resource/id/note"]) {
      const response = await worker.fetch(new Request("https://studykarle-frontend-staging.nikusi099.workers.dev" + pathname), {
        SERVICE_ENV: "staging",
        ASSETS: { fetch: () => assert.fail("backend routes must not reach static assets") },
      });
      assert.equal(response.status, 503, pathname);
      assert.equal(response.headers.get("cache-control"), "no-store");
      assert.equal((await response.json()).error, "STAGING_BACKEND_NOT_CONFIGURED");
    }
  } finally {
    globalThis.fetch = previous;
  }
});

test("upstream redirects and range responses retain status and location headers", async () => {
  const previous = globalThis.fetch;
  globalThis.fetch = async (request) => {
    assert.equal(request.redirect, "manual");
    return new Response(null, { status: 302, headers: { location: "/auth/google/callback?code=opaque" } });
  };
  try {
    const response = await worker.fetch(new Request("https://www.studykarle.me/api/auth/google"), {
      SERVICE_ENV: "production",
      ASSETS: { fetch: () => assert.fail("backend redirect must not reach assets") },
    });
    assert.equal(response.status, 302);
    assert.equal(response.headers.get("location"), "/auth/google/callback?code=opaque");
  } finally {
    globalThis.fetch = previous;
  }
});

test("fingerprinted assets are immutable and all workers.dev pages stay noindex", () => {
  const headers = readFileSync(new URL("../public/_headers", import.meta.url), "utf8");
  assert.match(headers, /\/assets\/\*\s+Cache-Control: public, max-age=31536000, immutable/);
  assert.match(headers, /https:\/\/:version\.:subdomain\.workers\.dev\/\*\s+X-Robots-Tag: noindex, nofollow/);
});

test("OAuth callback reaches active origin with state intact and a private redirect", async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async request => {
      assert.equal(request.url, "https://studykarle-backend-4ppc.onrender.com/api/auth/google/callback?code=fixture&state=a%2Bb");
      assert.equal(request.redirect, "manual");
      return new Response(null,{status:302,headers:{
        location:"https://www.studykarle.me/dashboard",
        "set-cookie":"studykarle_token=fixture; HttpOnly; Secure; SameSite=None; Partitioned"
      }});
    };
    const response = await worker.fetch(new Request("https://www.studykarle.me/api/auth/google/callback?code=fixture&state=a%2Bb"),{});
    assert.equal(response.status,302);
    assert.equal(response.headers.get("location"),"https://www.studykarle.me/dashboard");
    assert.match(response.headers.get("cache-control"),/no-store/);
    assert.match(response.headers.get("set-cookie"),/HttpOnly; Secure; SameSite=None; Partitioned/);
  } finally { globalThis.fetch = original; }
});

test("static policy protects framing and preserves the challenge and PDF worker", () => {
  const headers = readFileSync(new URL("../public/_headers", import.meta.url), "utf8");
  const global = headers.split("\n\n")[0];
  for (const directive of ["base-uri 'self'", "object-src 'none'", "frame-ancestors 'self'",
    "worker-src 'self' blob:", "https://challenges.cloudflare.com", "X-Frame-Options: SAMEORIGIN",
    "Strict-Transport-Security: max-age=86400"]) assert.ok(global.includes(directive), directive);
  assert.doesNotMatch(global, /'unsafe-inline'|'unsafe-eval'/);
});
