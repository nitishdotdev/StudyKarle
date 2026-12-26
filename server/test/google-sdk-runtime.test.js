// Actual installed Google SDK compatibility using only a disposable loopback
// provider. No production credentials, tokens, Drive IDs or provider writes.
const test = require("node:test");
const assert = require("node:assert/strict");
const { createServer } = require("node:http");
const { once } = require("node:events");
const { generateKeyPairSync } = require("node:crypto");
const { OAuth2Client, GoogleAuth } = require("google-auth-library");
const { google } = require("googleapis");

test("Google SDK refresh, list, range stream, retry, timeout and cleanup work against synthetic loopback", { timeout: 15000 }, async t => {
  const bytes = Buffer.from("%PDF-synthetic-sdk");
  let refreshes = 0, lists = 0, rangeReads = 0;
  const sockets = new Set();
  const server = createServer((req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    const send = (status, body) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
    if (url.pathname === "/token" && req.method === "POST") {
      refreshes++;
      req.resume();
      return req.once("end", () => send(200, { access_token: "synthetic-access", expires_in: 3600, token_type: "Bearer" }));
    }
    if (req.headers.authorization !== "Bearer synthetic-access") return send(401, { error: "fixture auth required" });
    if (url.pathname === "/drive/v3/files" && req.method === "GET") {
      lists++;
      if (lists === 1) return send(503, { error: { message: "fixture temporarily unavailable" } });
      return send(200, { files: [{ id: "synthetic-file", name: "Fixture" }] });
    }
    if (url.pathname === "/drive/v3/files/synthetic-file" && url.searchParams.get("alt") === "media") {
      assert.equal(req.headers.range, "bytes=0-3");
      rangeReads++;
      return res.writeHead(206, { "content-type": "application/pdf", "content-range": "bytes 0-3/" + bytes.length }).end(bytes.subarray(0, 4));
    }
    if (url.pathname === "/drive/v3/files/synthetic-timeout") {
      // Intentionally never send a response; client timeout must close it.
      return;
    }
    return send(404, { error: "fixture route not found" });
  });
  server.on("connection", socket => { sockets.add(socket); socket.once("close", () => sockets.delete(socket)); });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    for (const socket of sockets) socket.destroy();
    await new Promise(resolve => server.close(resolve));
  });
  const origin = "http://127.0.0.1:" + server.address().port;
  const auth = new OAuth2Client({
    clientId: "synthetic-client", clientSecret: "synthetic-secret",
    endpoints: { oauth2TokenUrl: origin + "/token" },
  });
  auth.setCredentials({ refresh_token: "synthetic-refresh" });
  const token = await auth.getAccessToken();
  assert.equal(token.token, "synthetic-access");
  assert.equal(refreshes, 1);
  const drive = google.drive({ version: "v3", auth, rootUrl: origin + "/" });
  const list = await drive.files.list({ pageSize: 2 }, {
    retry: true, retryConfig: { retry: 1, retryDelay: 1, statusCodesToRetry: [[500, 599]] }, timeout: 3000,
  });
  assert.equal(lists, 2);
  assert.equal(list.data.files[0].id, "synthetic-file");
  const range = await drive.files.get({ fileId: "synthetic-file", alt: "media" }, {
    headers: { Range: "bytes=0-3" }, responseType: "stream", timeout: 3000, retry: false,
  });
  const chunks = [];
  for await (const chunk of range.data) chunks.push(Buffer.from(chunk));
  assert.equal(range.status, 206);
  assert.deepEqual(Buffer.concat(chunks), bytes.subarray(0, 4));
  assert.equal(rangeReads, 1);
  await assert.rejects(
    drive.files.get({ fileId: "synthetic-timeout" }, { timeout: 100, retry: false }),
    error => /timeout|timed out|abort/i.test(String(error?.message)) || /TIMEOUT|ABORT/i.test(String(error?.code)),
    "ordinary synthetic timeout must terminate the request"
  );
  assert.equal(refreshes, 1);
});

test("GoogleAuth constructs the service-account client with a synthetic local key without contacting a provider", async () => {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const auth = new GoogleAuth();
  const client = auth.fromJSON({ type: "service_account", project_id: "synthetic-project",
    client_email: "fixture@example.invalid", private_key: privateKey.export({ type: "pkcs8", format: "pem" }),
  });
  assert.equal(client.email, "fixture@example.invalid");
  assert.equal(client.projectId, "synthetic-project");
  assert.equal(typeof client.getAccessToken, "function");
  // No token request made; real service-account provider exchange stays unverified.
});
