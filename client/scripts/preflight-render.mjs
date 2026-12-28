import assert from "node:assert/strict";
import { checkApi } from "./check-api-contract.mjs";
import { origin } from "./production-routes.mjs";

// Public GETs only. Never print bodies, cookies, file identifiers or tokens.
await checkApi("/api");
console.log("Production routes and live API contract passed");
async function get(path, status, label) {
  const response = await fetch(origin + "/api" + path, {
    headers: { Origin: "https://www.studykarle.me" },
    redirect: "error", cache: "no-store", signal: AbortSignal.timeout(20000),
  });
  assert.equal(response.status, status, label);
  assert.equal(response.headers.get("access-control-allow-origin"), "https://www.studykarle.me");
  assert.equal(response.headers.get("access-control-allow-credentials"), "true");
  const body = await response.json();
  assert.equal(body.success, status === 200);
  console.log(label, status);
  return body.data;
}
const root = await get("/public/library", 200, "Catalog");
assert.ok(root.folders.length);
const results = await get("/public/library/search?q=math", 200, "Search");
const pdf = results.items.find(item => item.mimeType === "application/pdf");
assert.ok(pdf?.nodeId, "Expected a public PDF in math results");
const id = encodeURIComponent(pdf.nodeId);
await get("/public/library/files/" + id, 200, "PDF metadata");
for (const path of ["/auth/me", "/saved", "/payments/me", "/payments/access", "/admin/stats"]) {
  await get(path, 401, path);
}
for (const action of ["preview", "download"]) {
  await get("/drive/files/" + id + "/" + action, 401, "Protected PDF " + action);
}
