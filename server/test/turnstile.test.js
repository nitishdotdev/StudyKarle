const test = require("node:test");
const assert = require("node:assert/strict");
const { createTurnstileMiddleware, verifyWithCloudflare, VERIFY_URL } = require("../src/middleware/turnstile");

function run(middleware, token) {
  const result = { status: 200, body: null, next: false };
  const req = {
    ip: "203.0.113.7",
    headers: token ? { "cf-turnstile-response": token } : {},
    get(name) { return this.headers[name.toLowerCase()]; },
  };
  const res = {
    status(code) { result.status = code; return this; },
    json(body) { result.body = body; return this; },
  };
  return new Promise((resolve) => {
    middleware(req, res, () => { result.next = true; resolve(result); });
    setImmediate(() => resolve(result));
  });
}

const valid = { success: true, hostname: "www.studykarle.me", action: "auth_request_otp" };

test("production auth request requires a token and fails closed without a secret", async () => {
  const noToken = await run(createTurnstileMiddleware({
    required: true,
    secretKey: "server-secret",
    action: "auth_request_otp",
    expectedHostnames: ["www.studykarle.me"],
    verify: async () => valid,
  }));
  assert.equal(noToken.status, 400);
  assert.equal(noToken.body.code, "TURNSTILE_REQUIRED");

  const missingSecret = await run(createTurnstileMiddleware({ required: true, action: "auth_request_otp" }), "token");
  assert.equal(missingSecret.status, 503);
});

test("accepts only Cloudflare success with the expected hostname and action", async () => {
  const accepted = await run(createTurnstileMiddleware({
    required: true,
    secretKey: "server-secret",
    action: "auth_request_otp",
    expectedHostnames: ["studykarle.me", "www.studykarle.me"],
    verify: async () => valid,
  }), "single-use-token");
  assert.equal(accepted.next, true);

  for (const result of [
    { ...valid, hostname: "attacker.example" },
    { ...valid, action: "auth_login" },
    { success: false, "error-codes": ["timeout-or-duplicate"] },
  ]) {
    const rejected = await run(createTurnstileMiddleware({
      required: true,
      secretKey: "server-secret",
      action: "auth_request_otp",
      expectedHostnames: ["www.studykarle.me"],
      verify: async () => result,
    }), "single-use-token");
    assert.equal(rejected.status, 403);
    assert.equal(rejected.body.code, "TURNSTILE_REJECTED");
  }
});

test("verification provider failures fail closed without passing the request", async () => {
  const result = await run(createTurnstileMiddleware({
    required: true,
    secretKey: "server-secret",
    action: "auth_request_otp",
    expectedHostnames: ["www.studykarle.me"],
    verify: async () => { throw new Error("network failure"); },
  }), "single-use-token");
  assert.equal(result.status, 503);
  assert.equal(result.body.code, "TURNSTILE_UNAVAILABLE");
  assert.equal(result.next, false);
});

test("sends the token to Cloudflare Siteverify and does not expose the secret in the URL", async () => {
  let request;
  const result = await verifyWithCloudflare("secret-value", "token-value", "203.0.113.9", async (url, init) => {
    request = { url, init };
    return { ok: true, json: async () => valid };
  });
  assert.equal(request.url, VERIFY_URL);
  assert.equal(request.init.method, "POST");
  const body = new URLSearchParams(request.init.body);
  assert.equal(body.get("secret"), "secret-value");
  assert.equal(body.get("response"), "token-value");
  assert.equal(body.get("remoteip"), "203.0.113.9");
  assert.equal(result.success, true);
});

test("classify only explicit token failures as rejections", async () => {
  const check = (status, codes, success = false) => verifyWithCloudflare("fixture", "fixture", "", async () => ({
    ok: status === 200, status, json: async () => ({ success, "error-codes": codes }),
  }));
  for (const code of ["invalid-input-response", "timeout-or-duplicate"]) {
    assert.equal((await check(400, [code])).success, false);
    assert.equal((await check(200, [code])).success, false);
  }
  await assert.rejects(check(400, [], true));
  await assert.rejects(check(200, ["invalid-input-secret"]));
  await assert.rejects(check(503, ["invalid-input-response"]));
  await assert.rejects(check(429, []));
});
