import { test } from "node:test";
import assert from "node:assert/strict";
import { checkPublicCatalog } from "../src/utils/catalogBootstrap.mjs";

const pathname = "/explore/f/202ac320-4af0-4ed8-b963-087c9027aa21/year-1";
const doc = (path = pathname) => ({
  getElementById: () => ({
    dataset: { catalogPath: path },
    querySelector: (selector) => selector === ":scope > .catalog-fallback" ? {} : null,
  }),
});
const response = (status, body, mime = "application/json; charset=utf-8") => ({
  ok: status === 200,
  status,
  headers: new Map([["content-type", mime]]),
  json: async () => body,
});
const metadata = {
  node: { nodeId: "202ac320-4af0-4ed8-b963-087c9027aa21", kind: "folder" },
  seo: { path: pathname }, ancestors: [], folders: [], files: [],
};

test("only exact anonymous public metadata permits direct enhancement", async () => {
  let count = 0;
  const verdict = await checkPublicCatalog(doc(), { pathname }, async (url, options) => {
    assert.equal(url, "/api/public/library/nodes/202ac320-4af0-4ed8-b963-087c9027aa21");
    assert.equal(options.credentials, "omit");
    assert.equal(options.cache, "no-store");
    assert.equal(options.headers.Accept, "application/json");
    count++;
    return response(200, { success: true, data: metadata });
  });
  assert.equal(count, 1);
  assert.deepEqual(verdict, { state: "enhance", path: pathname, endpoint: "/public/library/nodes/202ac320-4af0-4ed8-b963-087c9027aa21", data: metadata });
});

test("blocked, expired, malformed and intermediary results keep public HTML", async () => {
  const unverified = [
    async () => { throw new TypeError("Network unavailable"); },
    async () => response(400, "Request intercepted", "text/html"),
    async () => response(403, "Blocked by policy", "text/plain"),
    async () => response(429, { success: false, message: "Rate limited" }),
    async () => response(200, {}, "text/html"),
    async () => response(200, { success: true, data: { ...metadata, seo: { path: "/other" } } }),
    async () => response(404, {}),
  ];
  for (const fetcher of unverified) {
    assert.deepEqual(await checkPublicCatalog(doc(), { pathname }, fetcher), { state: "keep-server" });
  }
});

test("a structured authoritative denial invalidates the served snapshot, never upgrades it", async () => {
  for (const status of [401, 403, 404, 410]) {
    assert.deepEqual(await checkPublicCatalog(doc(), { pathname }, async () =>
      response(status, { success: false, message: "Resource not found" })), { state: "unavailable" });
  }
});

test("physical document path mismatch and unrelated routes do not fetch", async () => {
  const endpoint = async () => assert.fail("metadata must not be requested");
  assert.deepEqual(await checkPublicCatalog(doc(), { pathname: "/wrong" }, endpoint), { state: "ordinary-page" });
  assert.deepEqual(await checkPublicCatalog(doc("/login"), { pathname: "/login" }, endpoint), { state: "ordinary-page" });
  const legacy = "/explore/f/legacy-storage-fixture/year-1";
  assert.deepEqual(await checkPublicCatalog(doc(legacy), { pathname: legacy }, endpoint), { state: "ordinary-page" });
});
