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
  const headers = new Headers();
  health({}, { status() { return this; }, json(value) { payload = value; }, set(key, value) { headers.set(key, value); } });
  assert.deepEqual(payload, { success: true, data: { status: "ok" } });
  await checkApi("/api", async () => Response.json(payload, { headers }));
  for (const value of ["", "legacy;checkout=3;uploads=1", "uuid-v4;checkout=2;uploads=1", "uuid-v4;checkout=3;uploads=0"]) {
    const mock = async () => Response.json(payload, { headers: { "X-StudyKarle-Contract": value } });
    await assert.rejects(checkApi("/api", mock), /mismatch/);
  }
  await assert.rejects(checkApi("/api", async () => new Response(null, { status: 503 })), /unavailable/);
  await assert.rejects(checkApi("https://other.invalid", async () => Response.json(payload, { headers })), /target/);
});

test("a newer READY build is not the serving revision without both aliases", () => {
  const { verifyServingRelease } = require("../scripts/verify-serving-release");
  const prior = "a".repeat(40), newer = "b".repeat(40);
  const serving = { readyState: "READY", alias: ["studykarle.me", "www.studykarle.me"], meta: { githubCommitSha: prior } };
  const ready = { ...serving, alias: [], meta: { githubCommitSha: newer } };
  const live = { status: "live", commit: { id: prior } };
  const deploys = [{ deploy: { status: "build_failed", commit: { id: newer } } }, { deploy: live }];
  assert.equal(verifyServingRelease([serving, serving], deploys, prior), prior);
  assert.throws(() => verifyServingRelease([ready, ready], deploys), /assigned/);
  assert.throws(() => verifyServingRelease([serving, { ...ready, alias: serving.alias }], deploys), /disagree/);
  assert.throws(() => verifyServingRelease([serving, serving], deploys, newer), /Expected/);
  assert.throws(() => verifyServingRelease([serving, serving], [live, live]), /single/);
});
