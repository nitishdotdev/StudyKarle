const { test } = require("node:test");
const assert = require("node:assert/strict");
const { ledgerProblems } = require("../src/db/releaseCheck");
const expected = require("node:fs").readdirSync(require("node:path").join(__dirname, "../src/db/migrations")).filter(name => name.endsWith(".js"));
const { health } = require("../src/controllers/healthController");

test("only the complete, unique four-migration suffix permits release", () => {
  const before = expected.filter(name => !name.startsWith("20261226"));
  const changes = expected.filter(name => name.startsWith("20261226"));
  assert.equal(changes.length, 4);
  for (let state = 0; state < 81; state++) {
    const names = changes.flatMap((name, i) => Array(Math.floor(state / 3 ** i) % 3).fill(name));
    assert.equal(ledgerProblems(before.concat(names)).length === 0, state === 40);
  }
  assert.ok(ledgerProblems([...expected, "unknown.js"]).length);
});

test("production frontend accepts the matching server only", async () => {
  const { checkApi } = await import("../../client/scripts/check-api-contract.mjs");
  let payload;
  health({}, { status() { return this; }, json(value) { payload = value; }, set() { return this; } });
  const mock = data => async () => Response.json({ success: true, data });
  await checkApi("/api", mock(payload.data));
  for (const fields of [{ status: "ok" }, { ...payload.data, resourceIdentity: "legacy" },
      { ...payload.data, checkoutVersion: 2 }, { ...payload.data, uploadOperations: false }]) {
    await assert.rejects(checkApi("/api", mock(fields)), /mismatch/);
  }
  await assert.rejects(checkApi("/api", async () => new Response(null, { status: 503 })), /unavailable/);
  await assert.rejects(checkApi("https://other.invalid", mock(payload.data)), /target/);
});
