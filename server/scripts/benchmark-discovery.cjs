// Use only on a migrated, disposable test database. No Drive or email calls.
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { once } = require("node:events");
require("dotenv").config();
assert(!process.env.DATABASE_URL && process.env.DB_HOST === "127.0.0.1" &&
  process.env.DB_NAME === "studykarle_course_test_journey");
const prefix = randomUUID();
const root = prefix + "-root";
Object.assign(process.env, { NODE_ENV: "test", JWT_SECRET: randomUUID(), GOOGLE_DRIVE_FOLDER_ID: root });
const db = require("../src/config/db");
const app = require("../src/app");
const token = require("../src/services/tokenService");
const identities = require("../src/models/driveResourceIdModel");

async function main() {
  const folders = Array.from({ length: 8 }, (_, i) => ({
    drive_id: prefix + "-d" + i, parent_drive_id: i ? prefix + "-d" + (i - 1) : root,
    kind: "folder", depth: i + 1, name: i ? "Level " + i : "Year 3",
    mime_type: "application/vnd.google-apps.folder", path: "Level " + i,
  }));
  const files = Array.from({ length: 64 }, (_, i) => ({
    drive_id: prefix + "-f" + i, parent_drive_id: i < 60 ? root : folders.at(-1).drive_id,
    kind: "file", depth: i < 60 ? 1 : 9, name: "Discovery " + i + ".pdf",
    mime_type: "application/pdf", path: "Discovery " + i + ".pdf",
  }));
  const nodes = folders.concat(files);
  const ids = [root, ...nodes.map(node => node.drive_id)];
  const measures = [["saved", "/api/saved"], ["search", "/api/search?q=Discovery%2063"], ["metadata", "/api/drive/files/"]];
  const selected = process.argv.slice(2);
  assert(selected.every(key => measures.some(([name]) => key === name)), "Unknown benchmark");
  let server, user;
  try {
    [user] = await db("users").insert({ name: "Fixture", email: prefix + "@example.invalid", role: "student" }).returning("*");
    await db("drive_nodes").insert(nodes);
    await identities.ensure(ids);
    await db("saved_files").insert(files.map(file => ({ user_id: user.id, drive_id: file.drive_id })));
    const resource = (await identities.publicIds(ids)).get(files.at(-1).drive_id);
    if (process.env.BENCH_CLIENT_DIST) {
      return await require("./saved-browser.cjs")(app, token.signToken(user.id, user.token_version || 0),
        process.env.BENCH_CLIENT_DIST, files.length);
    }
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const origin = "http://127.0.0.1:" + server.address().port;
    const headers = { cookie: "studykarle_token=" + token.signToken(user.id, user.token_version || 0) };
    // The local pg connections use plain loopback sockets. Count incoming
    // protocol bytes only, never payloads. Keep warmed sockets across calls.
    const sockets = new Set();
    db.client.pool.on("acquireSuccess", (_, client) => sockets.add(client.connection.stream));
    const received = () => [...sockets].reduce((sum, socket) => sum + socket.bytesRead, 0);
    let queries = 0;
    db.on("query", () => queries++);
    for (const [name, route] of measures) {
      if (selected.length && !selected.includes(name)) continue;
      const path = name === "metadata" ? route + resource : route;
      const times = [], counts = new Set(), pgBytes = [];
      let bytes = 0;
      for (let i = -5; i < 100; i++) {
        queries = 0;
        const before = received();
        const start = performance.now();
        const res = await fetch(origin + path, { headers });
        const body = await res.text();
        const elapsed = performance.now() - start;
        assert.equal(res.status, 200, name);
        const { data } = JSON.parse(body);
        if (name === "search") assert.equal(data.length, 1, "Use a fresh, isolated benchmark database");
        if (name === "saved") {
          assert.equal(data.files.length, files.length);
          assert.equal(data.files.filter(f => f.canPreview).length, 60);
        }
        const hit = name === "saved" ? data.files.find(f => f.driveId === resource)
          : name === "search" ? data.find(f => f.nodeId === resource) : data.node;
        assert.equal(hit.protected, true);
        assert.equal(hit.canPreview, false);
        assert.equal(hit.canDownload, false);
        assert(!body.includes(prefix));
        if (i >= 0) {
          times.push(elapsed);
          pgBytes.push(received() - before);
          counts.add(queries);
          bytes = Buffer.byteLength(body);
        }
      }
      times.sort((a,b) => a - b);
      pgBytes.sort((a,b) => a - b);
      assert(pgBytes[0] > 0);
      console.log(JSON.stringify({ name, pgBytes: pgBytes[49], counts: [...counts], bytes, ms: [times[49],times[94],times[98]], rss: process.memoryUsage().rss }));
    }
  } finally {
    if (server) { server.closeAllConnections(); server.close(); }
    if (user) {
      await db("saved_files").where({ user_id: user.id }).del();
      await db("users").where({ id: user.id }).del();
    }
    await db("drive_nodes").whereIn("drive_id", ids).del();
    await db("drive_resource_ids").whereIn("storage_id", ids).del();
    await db.destroy();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
