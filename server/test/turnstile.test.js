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

test("wrong secret, upstream outage and transport failure never reach auth", async () => {
  for (const fetch of [
    async () => ({ok:false,status:400,json:async()=>({"error-codes":["invalid-input-secret"],success:false})}),
    async () => ({ok:false,status:502}),
    async () => { throw new Error("offline"); },
  ]) {
    const result = await run(createTurnstileMiddleware({secretKey:"fixture",fetch}),"fixture");
    assert.equal(result.status,503);
    assert.equal(result.body.code,"TURNSTILE_UNAVAILABLE");
    assert.equal(result.next,false);
  }
});

test("activation requires fresh signed evidence for this candidate and configuration", () => {
  const {generateKeyPairSync,sign} = require("node:crypto");
  const {binding,gate,checks} = require("../scripts/auth-release.cjs");
  const {publicKey, privateKey} = generateKeyPairSync("ed25519");
  const env = {
    AUTH_ACTIVATION:"enforce", AUTH_CONFIG_VERSION:"one",
    RENDER_GIT_COMMIT:"a".repeat(40), GITHUB_SHA:"a".repeat(40),
    GOOGLE_OAUTH_REDIRECT_URI:"https://www.studykarle.me/api/auth/google/callback",
    GOOGLE_OAUTH_CLIENT_ID:"fixture", TURNSTILE_SITE_KEY:"public", TURNSTILE_SECRET_KEY:"private",
    AUTH_RELEASE_PUBLIC_KEY:Buffer.from(publicKey.export({type:"spki",format:"pem"})).toString("base64"),
  };
  const record = {...binding(env,true),schema:1,service:"srv-dcp0bl4s728c73akfsr0",at:Date.now(),
    previousBackend:"b".repeat(40),previousWorker:"cccccccc-cccc-cccc-cccc-cccccccccccc",
    passed:Object.fromEntries(checks.map(k=>[k,true]))};
  function issue() {
    const raw = Buffer.from(JSON.stringify(record));
    env.AUTH_RELEASE_EVIDENCE = raw.toString("base64");
    env.AUTH_RELEASE_SIGNATURE = sign(null,raw,privateKey).toString("base64");
  }
  issue();
  gate(env,true);
  gate(env,false);
  for (const field of ["RENDER_GIT_COMMIT","TURNSTILE_SECRET_KEY","GOOGLE_OAUTH_CLIENT_ID",
    "AUTH_CONFIG_VERSION","AUTH_ACTIVATION","AUTH_RELEASE_SIGNATURE","TURNSTILE_SITE_KEY"]) {
    assert.throws(()=>gate({...env,[field]:"changed"},true));
  }
  assert.throws(()=>gate({...env,GITHUB_SHA:"b".repeat(40)},false));
  assert.throws(()=>gate(env,true,record.at+3600001));
  gate(env,true,record.at+3600001,true);
  record.passed.duplicate = false;
  issue();
  assert.throws(()=>gate(env,true));
});

test("authenticated smoke rejects redirects, lost sessions, lost entitlement and denied files", async () => {
  const {smoke} = require("../scripts/auth-smoke.cjs");
  const env = {AUTH_TEST_SESSION:"fixture",AUTH_TEST_USER_ID:"test",AUTH_TEST_NODE_ID:"one"};
  for (const fault of ["none","redirect","session","access","file","cache"]) {
    let n = 0;
    const request = async (url, options) => {
      assert.equal(new URL(url).origin,"https://www.studykarle.me");
      assert.equal(options.redirect,"error");
      assert.equal(options.headers.cookie,"studykarle_token=fixture");
      const data = [{id:"test"},{hasAccess:fault!=="access"},
        {node:{nodeId:"one",protected:true,canPreview:fault!=="file"}},
        {id:fault==="session"?"wrong":"test"}][n++];
      return Response.json({success:true,data},{status:fault==="redirect"?302:200,
        headers:{"cache-control":fault==="cache"?"public":"private, no-store"}});
    };
    if (fault==="none") { await smoke(env,request); assert.equal(n,4); }
    else await assert.rejects(smoke(env,request));
  }
});

test("canary requires six genuine action matches and provider-confirmed expiry and replay", async () => {
  const {qualify} = require("../scripts/auth-canary.cjs");
  const {actions} = require("../scripts/auth-release.cjs");
  const env = {RENDER_GIT_COMMIT:"a".repeat(40),AUTH_CONFIG_VERSION:"one",
    GOOGLE_OAUTH_REDIRECT_URI:"https://www.studykarle.me/api/auth/google/callback",
    GOOGLE_OAUTH_CLIENT_ID:"fixture",TURNSTILE_SITE_KEY:"site",TURNSTILE_SECRET_KEY:"secret"};
  const tokens = ["expired",...actions,"wrongAction","wrongHost"];
  for (const broken of [false,true]) {
    const used = new Set();
    const provider = async (url,init)=>{
      const token = new URLSearchParams(init.body).get("response");
      if (token === "not-a-token" || (broken && token === "wrongHost"))
        return Response.json({success:false,"error-codes":["invalid-input-response"]});
      if (used.has(token) || token === "expired")
        return Response.json({success:false,"error-codes":["timeout-or-duplicate"]});
      used.add(token);
      return Response.json({success:true,hostname:"www.studykarle.me",
        action:token.startsWith("wrong")?"auth_login":token});
    };
    const check = qualify(env,tokens.values(),provider,async ms=>assert.ok(ms > 300000),async()=>{});
    if (broken) await assert.rejects(check);
    else assert.equal(Object.keys((await check).passed).length,14);
  }
});

test("canary refuses mismatched widget settings", () => {
  const {checkSource} = require("../scripts/auth-canary.cjs");
  const env = {TURNSTILE_SITE_KEY:"fixture"};
  const source = {site:"fixture",origin:"https://www.studykarle.me"};
  checkSource(source,env);
  assert.throws(()=>checkSource({...source,site:"other"},env));
  assert.throws(()=>checkSource({...source,origin:"https://example.com"},env));
});

test("application release is service and revision pinned and cannot override activation", async () => {
  const {applicationOnly,gate} = require("../scripts/auth-release.cjs");
  const env = {AUTH_APPLICATION_REVISION:"a".repeat(40),RENDER_GIT_COMMIT:"a".repeat(40),
    RENDER_SERVICE_ID:"srv-dcp0bl4s728c73akfsr0",
    GOOGLE_OAUTH_REDIRECT_URI:"https://www.studykarle.me/api/auth/google/callback"};
  assert.equal(applicationOnly(env),true);
  for(const key of Object.keys(env)) assert.equal(applicationOnly({...env,[key]:"invalid"}),false);
  for(const key of ["AUTH_ACTIVATION","AUTH_RELEASE_EVIDENCE","AUTH_RELEASE_SIGNATURE"])
    for(const value of ["","enforce","invalid"]) assert.equal(applicationOnly({...env,[key]:value}),false);
  assert.throws(()=>gate(env,false));
  assert.throws(()=>gate(env,true));
});
