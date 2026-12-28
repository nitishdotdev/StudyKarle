process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test_secret_change_me";
process.env.RESEND_API_KEY = "re_dummy";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("http");
const path = require("path");

function stub(rel, exports) {
  const full = require.resolve(path.join(__dirname, "..", "src", rel));
  require.cache[full] = {
    id: full,
    filename: full,
    loaded: true,
    exports: exports,
  };
}

stub("config/db.js", {
  raw: async function () {
    return { rows: [{ "?column?": 1 }] };
  },
});

const app = require("../src/app");

let server;
let port;

test.before(
  () =>
    new Promise(function (resolve) {
      server = app.listen(0, function () {
        port = server.address().port;
        resolve();
      });
    })
);

test.after(
  () =>
    new Promise(function (resolve) {
      server.close(resolve);
    })
);

function request(method, pathname, headers, body) {
  return new Promise(function (resolve, reject) {
    const req = http.request(
      { port: port, method: method, path: pathname, headers: headers || {} },
      function (res) {
        let data = "";
        res.on("data", function (chunk) {
          data += chunk;
        });
        res.on("end", function () {
          let bodyJson = data;
          try {
            bodyJson = JSON.parse(data);
          } catch (err) {
            bodyJson = data;
          }
          resolve({
            status: res.statusCode,
            body: bodyJson,
            headers: res.headers,
            keys:
              bodyJson && bodyJson.data ? Object.keys(bodyJson.data).sort() : [],
          });
        });
      }
    );
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

function get(pathname) {
  return request("GET", pathname);
}

test("GET /health returns 200 with minimal payload on the real app", async () => {
  const res = await get("/health");
  assert.equal(res.status, 200);
  assert.equal(res.body.success, true);
  assert.equal(res.body.data.status, "ok");
  assert.deepEqual(res.keys, ["status"]);
  assert.equal(res.headers["x-studykarle-contract"], "uuid-v4;checkout=3;uploads=1");
});

test("GET /api/health matches GET /health", async () => {
  const res = await get("/api/health");
  assert.equal(res.status, 200);
  assert.equal(res.body.success, true);
  assert.equal(res.body.data.status, "ok");
  assert.deepEqual(res.keys, ["status"]);
  assert.equal(res.headers["x-studykarle-contract"], "uuid-v4;checkout=3;uploads=1");
});

test("GET /health does not require authentication", async () => {
  const res = await get("/health");
  assert.equal(res.status, 200);
  assert.notEqual(res.status, 401);
});

test("POST /api without X-Requested-With is rejected as CSRF", async () => {
  const res = await request(
    "POST",
    "/api/auth/login",
    { "content-type": "application/json" },
    "{}"
  );
  assert.equal(res.status, 403);
  assert.equal(res.body.success, false);
});

test("POST /api with X-Requested-With but no CSRF token is rejected", async () => {
  const res = await request(
    "POST",
    "/api/auth/login",
    {
      "content-type": "application/json",
      "x-requested-with": "XMLHttpRequest",
    },
    "{}"
  );
  assert.equal(res.status, 403);
  assert.equal(res.body.success, false);
});

test("GET /api/csrf-token issues a token and a CSRF cookie", async () => {
  const res = await get("/api/csrf-token");
  assert.equal(res.status, 200);
  assert.equal(res.body.success, true);
  assert.equal(typeof res.body.data.csrfToken, "string");
  assert.ok(res.body.data.csrfToken.length > 8);
  const setCookie = res.headers["set-cookie"] || [];
  assert.ok(
    setCookie.some(function (c) {
      return /csrf/i.test(c);
    }),
    "expected a CSRF cookie"
  );
});

test("POST /api with a mismatched CSRF cookie and header is rejected", async () => {
  const issued = await get("/api/csrf-token");
  const cookies = (issued.headers["set-cookie"] || [])
    .map(function (c) {
      return c.split(";")[0];
    })
    .join("; ");
  const res = await request(
    "POST",
    "/api/auth/login",
    {
      "content-type": "application/json",
      "x-requested-with": "XMLHttpRequest",
      "x-csrf-token": "not-the-issued-token",
      cookie: cookies,
    },
    "{}"
  );
  assert.equal(res.status, 403);
});

test("POST /api with a valid CSRF token is not a CSRF rejection", async () => {
  const issued = await get("/api/csrf-token");
  const token = issued.body.data.csrfToken;
  const cookies = (issued.headers["set-cookie"] || [])
    .map(function (c) {
      return c.split(";")[0];
    })
    .join("; ");
  const res = await request(
    "POST",
    "/api/auth/login",
    {
      "content-type": "application/json",
      "x-requested-with": "XMLHttpRequest",
      "x-csrf-token": token,
      cookie: cookies,
    },
    "{}"
  );
  assert.notEqual(res.status, 403);
  assert.equal(res.status, 400);
});

test("CORS preflight from an untrusted origin is rejected", async () => {
  const res = await request("OPTIONS", "/api/auth/login", {
    Origin: "https://evil.example",
    "Access-Control-Request-Method": "POST",
    "Access-Control-Request-Headers":
      "content-type,x-requested-with,x-csrf-token",
  });
  assert.ok(res.status >= 400);
  assert.notEqual(
    res.headers["access-control-allow-origin"],
    "https://evil.example"
  );
});

test("CORS preflight from a trusted origin is allowed", async () => {
  const res = await request("OPTIONS", "/api/auth/login", {
    Origin: "http://localhost:5173",
    "Access-Control-Request-Method": "POST",
    "Access-Control-Request-Headers":
      "content-type,x-requested-with,x-csrf-token",
  });
  assert.ok(res.status < 400);
  assert.equal(
    res.headers["access-control-allow-origin"],
    "http://localhost:5173"
  );
});

test("the authored worksheet serves only four fixed assets without authentication or cookies", async () => {
  const base = "/worksheets/bcs302-cache-mapping";
  const html = await get(base + ".html");
  assert.equal(html.status, 200);
  assert.match(html.headers["content-type"], /^text\/html/);
  assert.equal(html.headers["x-robots-tag"], "noindex, follow");
  assert.equal(html.headers["referrer-policy"], "no-referrer");
  assert.match(html.headers["content-security-policy"], /default-src 'none'.*img-src 'self'/);
  assert.equal(html.headers["set-cookie"], undefined);
  assert.match(html.body, /loading="lazy"/);
  assert.match(html.body, /160w, .*320w/);
  const pdf = await request("GET", base + ".pdf", { Range: "bytes=0-4" });
  assert.equal(pdf.status, 206);
  assert.equal(pdf.body, "%PDF-");
  assert.equal(pdf.headers["content-type"], "application/pdf");
  assert.equal(pdf.headers["cache-control"], "public, max-age=300, must-revalidate");
  assert.equal(pdf.headers["set-cookie"], undefined);
  for (const [suffix, bytes] of [["-a99d7e826be9-160.webp", 3720], ["-e4018294e728-320.webp", 11912]]) {
    const image = await request("HEAD", base + suffix);
    assert.equal(image.status, 200);
    assert.equal(image.headers["content-type"], "image/webp");
    assert.equal(image.headers["content-length"], String(bytes));
    assert.equal(image.headers["cache-control"], "public, max-age=31536000, immutable");
    assert.equal(image.headers["set-cookie"], undefined);
    const cached = await request("GET", base + suffix, { "If-None-Match": image.headers.etag });
    assert.equal(cached.status, 304);
  }
  for (const asset of ["/worksheets/", base + ".html/", base + "Xpdf", "/worksheets/private.pdf"]) {
    assert.equal((await get(asset)).status, 404);
  }
});

test("only two known worksheet digests can use the opt-in CDN, with dedupe and fail-closed output", async () => {
  const { readFileSync } = require("node:fs");
  const { createThumbnailReader, variants } = require("../src/services/worksheetThumbnailDelivery");
  const [small, large] = variants;
  const makePath = ({ sha, width }) => path.join(__dirname, "..", "public", "worksheets",
    "bcs302-cache-mapping-" + sha.slice(0, 12) + "-" + width + ".webp");
  const original = readFileSync(makePath(small));
  const config = { WORKSHEET_THUMBNAIL_CDN_ENABLED: "true", WORKSHEET_THUMBNAIL_CLOUD_NAME: "fixture-test",
    WORKSHEET_THUMBNAIL_VERSION_160: "v100", WORKSHEET_THUMBNAIL_VERSION_320: "v101" };
  const attempts = [];
  const readImage = createThumbnailReader(config, async (url, options) => {
    attempts.push({ url, options });
    if (url.endsWith("-320.webp")) {
      const invalid = readFileSync(makePath(large));
      invalid[200] ^= 1;
      return new Response(invalid, { headers: { "content-type": "image/webp" } });
    }
    return new Response(original, { headers: { "content-type": "image/webp" } });
  });
  assert.deepEqual(await Promise.all([readImage(160), readImage(160), readImage(160)]), [original, original, original]);
  assert.equal(attempts.length, 1);
  assert.equal(attempts[0].url, "https://res.cloudinary.com/fixture-test/image/upload/v100/studykarle/public-thumbnails/" + small.sha + "-160.webp");
  assert.equal(attempts[0].options.redirect, "error");
  assert.equal(attempts[0].options.headers, undefined);
  assert.equal(await readImage(321), null);
  assert.equal(await readImage(320), null);
  assert.equal(await readImage(320), null);
  assert.equal(attempts.length, 2);
  for (const invalid of [{}, { ...config, WORKSHEET_THUMBNAIL_VERSION_320: "v0" },
    { ...config, WORKSHEET_THUMBNAIL_CLOUD_NAME: "../private" }]) {
    let called = false;
    const disabled = createThumbnailReader(invalid, () => { called = true; });
    assert.equal(await disabled(160), null);
    assert.equal(called, false);
  }
});

test("cold real HTTP responds with local images before Cloudinary settles", async (t) => {
  const express = require("express");
  const { readFileSync } = require("node:fs");
  const { createPublicWorksheetRouter } = require("../src/routes/publicWorksheetRoutes");
  const { createThumbnailReader, variants } = require("../src/services/worksheetThumbnailDelivery");
  const config = { WORKSHEET_THUMBNAIL_CDN_ENABLED: "true", WORKSHEET_THUMBNAIL_CLOUD_NAME: "fixture-test",
    WORKSHEET_THUMBNAIL_VERSION_160: "v100", WORKSHEET_THUMBNAIL_VERSION_320: "v101" };
  const outstanding = new Map();
  let attempts = 0;
  const reader = createThumbnailReader(config, (url) => {
    attempts++;
    const width = url.endsWith("-160.webp") ? 160 : 320;
    return new Promise((resolve) => { outstanding.set(width, resolve); });
  });
  const app = express();
  app.use("/worksheets", createPublicWorksheetRouter(reader));
  const local = app.listen(0, "127.0.0.1");
  t.after(() => local.close());
  await new Promise((resolve) => local.once("listening", resolve));
  const route = ({ sha, width }) => "/worksheets/bcs302-cache-mapping-" + sha.slice(0, 12) + "-" + width + ".webp";
  const url = (variant) => "http://127.0.0.1:" + local.address().port + route(variant);
  const dl = (variant, options) => fetch(url(variant), { signal: AbortSignal.timeout(1500), ...options });
  const [small, large] = variants;
  const bytes = (variant) => readFileSync(path.join(__dirname, "..", "public", route(variant)));
  const read = async (reply) => Buffer.from(await reply.arrayBuffer());
  for (const variant of variants) {
    const requests = await Promise.all([dl(variant), dl(variant)]);
    for (const reply of requests) {
      assert.equal(reply.status, 200);
      assert.equal(reply.headers.get("x-worksheet-image-source"), "local");
      assert.deepEqual(await read(reply), bytes(variant));
      assert.equal(reply.headers.get("etag"), '"' + variant.sha + '"');
    }
  }
  for (const pathname of ["/worksheets/not-published.pdf", "/worksheets/BCS302-cache-mapping.pdf",
    "/worksheets/bcs302-cache-mapping.pdf/"]) {
    const reply = await fetch("http://127.0.0.1:" + local.address().port + pathname, {
      signal: AbortSignal.timeout(1500),
    });
    assert.equal(reply.status, 404);
  }
  assert.equal(attempts, 2);
  // This would not be reached before the client deadlines if either real
  // HTTP response waited for the artificial upstream to settle.
  outstanding.get(160)(new Response(bytes(small), { headers: { "content-type": "image/webp" } }));
  outstanding.get(320)(new Response(null, { status: 503 }));
  await Promise.all([reader(160), reader(320)]);
  const warm = await dl(small);
  assert.equal(warm.headers.get("x-worksheet-image-source"), "cloudinary");
  assert.deepEqual(await read(warm), bytes(small));
  const failed = await dl(large);
  assert.equal(failed.headers.get("x-worksheet-image-source"), "local");
  assert.deepEqual(await read(failed), bytes(large));
  const head = await dl(small, { method: "HEAD" });
  assert.equal(head.headers.get("x-worksheet-image-source"), "local");
  const range = await dl(small, { headers: { Range: "bytes=0-9" } });
  assert.equal(range.status, 206);
  assert.equal(range.headers.get("x-worksheet-image-source"), "local");
  assert.equal(attempts, 2);
});

test("error responses retain intended validation details and omit unexpected internal details", (t) => {
  const handler = require("../src/middleware/errorHandler");
  const logger = require("../src/utils/logger");
  const ApiError = require("../src/utils/ApiError");
  const env = require("../src/config/env");
  const messages = [];
  t.mock.method(logger, "error", (...args) => messages.push(args));
  function render(error) {
    const result = {};
    const res = {
      status(code) { result.status = code; return this; },
      json(body) { result.body = body; return this; },
    };
    handler(error, { method: "GET", originalUrl: "/fixture?query=private-test-value" }, res, () => {});
    return result;
  }
  const intended = render(ApiError.badRequest("Invalid field", [{ field: "email", message: "Required" }]));
  assert.equal(intended.status, 400);
  assert.deepEqual(intended.body.details, [{ field: "email", message: "Required" }]);
  const fixtureError = Object.assign(new Error("Fixture error"), { details: { diagnostic: "private-test-value" } });
  const priorMode = env.isProduction;
  try {
    env.isProduction = false;
    const development = render(fixtureError);
    assert.equal(development.status, 500);
    assert.equal(development.body.details, undefined);
    assert.equal(development.body.stack, fixtureError.stack);
    assert.deepEqual(messages[0], ["Unhandled API request (HTTP 500)", fixtureError]);
    env.isProduction = true;
    const production = render(fixtureError);
    assert.equal(production.status, 500);
    assert.equal(production.body.message, "Something went wrong. Please try again.");
    assert.equal(production.body.details, undefined);
    assert.equal(production.body.stack, undefined);
    assert.deepEqual(messages[1], ["Unhandled API request (HTTP 500)", undefined]);
  } finally {
    env.isProduction = priorMode;
  }
});
