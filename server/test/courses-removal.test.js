const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test_jwt_secret_for_courses_removal_0123456789";
process.env.CSRF_SECRET = "test_csrf_secret_for_courses_removal_0123456789";
process.env.OTP_SECRET = "test_otp_secret_for_courses_removal_0123456789";

const app = require("../src/app");

function startServer() {
  return new Promise(function (resolve) {
    const server = http.createServer(app);
    server.listen(0, "127.0.0.1", function () {
      resolve({ server: server, port: server.address().port });
    });
  });
}

function request(port, method, requestPath) {
  return new Promise(function (resolve, reject) {
    const req = http.request(
      { host: "127.0.0.1", port: port, method: method, path: requestPath },
      function (res) {
        let raw = "";
        res.on("data", function (chunk) {
          raw += chunk;
        });
        res.on("end", function () {
          resolve({ status: res.statusCode, headers: res.headers, text: raw });
        });
      }
    );
    req.on("error", reject);
    req.end();
  });
}

test("Courses API and admin course-publication endpoints are no longer served", async function () {
  const { server, port } = await startServer();
  try {
    const removed = [
      ["GET", "/api/public/courses"],
      ["GET", "/api/public/courses/any-course"],
      ["POST", "/api/public/courses/any-course/events"],
      ["GET", "/seo/courses"],
      ["GET", "/seo/courses/any-course"],
    ];
    for (const [method, route] of removed) {
      const res = await request(port, method, route);
      assert.notEqual(res.status, 200, method + " " + route + " must not serve content");
      assert.ok(res.status >= 400, method + " " + route + " should be a client error");
    }

    for (const route of ["/api/admin/course-publications", "/api/admin/course-analytics"]) {
      const res = await request(port, "GET", route);
      assert.ok([401, 403, 404].includes(res.status), route + " must not be reachable anonymously");
    }
  } finally {
    server.close();
  }
});

test("Sitemap contains no Courses URLs", async function () {
  const { server, port } = await startServer();
  try {
    const res = await request(port, "GET", "/seo/sitemap.xml");
    assert.equal(res.status, 200);
    assert.equal(res.text.indexOf("/courses"), -1);
  } finally {
    server.close();
  }
});

test("Vercel config permanently redirects obsolete /courses URLs to the public explorer", function () {
  const config = JSON.parse(
    fs.readFileSync(path.join(__dirname, "../../client/vercel.json"), "utf8")
  );
  const redirects = config.redirects || [];
  assert.ok(
    redirects.some((r) => r.source === "/courses" && r.destination === "/explore" && r.permanent === true)
  );
  assert.ok(
    redirects.some((r) => r.source === "/courses/:path*" && r.destination === "/explore" && r.permanent === true)
  );
  const rewrites = config.rewrites || [];
  assert.equal(rewrites.filter((r) => r.source.indexOf("/courses") === 0).length, 0);
});
