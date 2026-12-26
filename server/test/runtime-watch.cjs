// Synthetic, isolated native-watch runtime check; never reads production data.
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { existsSync, utimesSync } = require("node:fs");
const { createServer } = require("node:net");
const { join } = require("node:path");
const { setTimeout: delay } = require("node:timers/promises");
const { once } = require("node:events");

async function main() {
  const root = join(__dirname, "..");
  assert.equal(existsSync(join(root, ".env")), false, "watch fixture requires no local .env");
  assert.equal(existsSync(join(root, "..", ".env")), false, "watch fixture requires no root .env");
  const portProbe = createServer();
  portProbe.listen(0, "127.0.0.1");
  await once(portProbe, "listening");
  const port = portProbe.address().port;
  await new Promise(resolve => portProbe.close(resolve));
  const entry = join(root, "server.js");
  const child = spawn(process.execPath, ["--watch", "server.js"], {
    cwd: root, detached: true, stdio: ["ignore", "pipe", "pipe"],
    env: { PATH: process.env.PATH || "", NODE_ENV: "test", PORT: String(port),
      DB_HOST: "127.0.0.1", DB_PORT: "1", DB_NAME: "studykarle_course_test_watch", DB_USER: "fixture",
      JWT_SECRET: "synthetic-watch-secret", DRIVE_SYNC_ON_START: "false", DRIVE_SYNC_INTERVAL_MS: "0" },
  });
  let output = "";
  for (const stream of [child.stdout, child.stderr]) stream.on("data", value => {
    output = (output + value.toString()).slice(-4096);
  });
  async function health() {
    const until = Date.now() + 15000;
    while (Date.now() < until) {
      assert.equal(child.exitCode, null, "watch process must stay running");
      try {
        const response = await fetch("http://127.0.0.1:" + port + "/health", { signal: AbortSignal.timeout(500) });
        if (response.ok && (await response.json()).data?.status === "ok") return;
      } catch {}
      await delay(100);
    }
    throw new Error("isolated watch health did not respond");
  }
  try {
    const start = Date.now();
    await health();
    const initialUntil = Date.now() + 5000;
    while (!output.includes("StudyKarle API running on port") && Date.now() < initialUntil) await delay(100);
    assert.ok(output.includes("StudyKarle API running on port"), "initial process started");
    const startupMs = Date.now() - start;
    output = "";
    const changed = Date.now();
    utimesSync(entry, new Date(), new Date());
    const until = Date.now() + 15000;
    while (!output.includes("Restarting") && Date.now() < until) await delay(100);
    assert.ok(output.includes("Restarting"), "watch process reports restart");
    // The old child may briefly remain reachable after the watcher logs
    // Restarting. Require the new listener's startup event first.
    const readyUntil = Date.now() + 15000;
    while (!output.includes("StudyKarle API running on port") && Date.now() < readyUntil) await delay(100);
    assert.ok(output.includes("StudyKarle API running on port"), "replacement process started");
    await health();
    console.log("SYNTHETIC_RUNTIME_WATCH " + JSON.stringify({ node: process.version, startupMs, restartMs: Date.now() - changed }));
  } finally {
    try { process.kill(-child.pid, "SIGTERM"); } catch {}
    await Promise.race([once(child, "exit"), delay(3000)]);
    if (child.exitCode === null) try { process.kill(-child.pid, "SIGKILL"); } catch {}
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
