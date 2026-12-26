"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const vm = require("node:vm");

const serviceSource = fs.readFileSync(
  require.resolve("../src/services/driveSyncService"),
  "utf8"
);

const projection = [
  "drive_id", "parent_drive_id", "name", "mime_type", "kind", "depth",
  "path", "position", "size_bytes", "created_time", "modified_time",
];

const file = {
  driveId: "fixture-file",
  parentDriveId: "fixture-folder",
  name: "Example",
  mimeType: "application/pdf",
  kind: "file",
  depth: 2,
  path: "Fixtures/Example",
  sizeBytes: 2048,
  createdTime: "2026-12-17T08:20:00.000Z",
  modifiedTime: "2026-12-17T09:20:00.000Z",
};

const oldFile = {
  id: 33,
  drive_id: file.driveId,
  parent_drive_id: file.parentDriveId,
  name: file.name,
  mime_type: file.mimeType,
  kind: file.kind,
  depth: file.depth,
  path: file.path,
  position: 0,
  size_bytes: "2048",
  created_time: new Date(file.createdTime),
  modified_time: new Date(file.modifiedTime),
  last_synced_at: "unused",
  created_at: "unused",
  updated_at: "unused",
};

function harness({ existing = [oldFile], nodes = [file], walkError, selectError, mergeError } = {}) {
  const calls = [];
  const db = table => {
    if (table === "drive_sync_state") {
      return { where: () => ({ update: async fields => calls.push(["state", fields.status]) }) };
    }
    assert.equal(table, "drive_nodes");
    return {
      async select(...columns) {
        calls.push(["select", columns]);
        if (selectError) throw selectError;
        // Only expose the actual projected fields. A required omission must fail parity tests.
        return existing.map(row => Object.fromEntries(columns.map(column => [column, row[column]])));
      },
      insert(row) {
        calls.push(["insert", row]);
        return {
          onConflict: key => ({
            async merge(changes) {
              calls.push(["merge", key, changes]);
              if (mergeError) throw mergeError;
            },
          }),
        };
      },
      whereIn(key, ids) {
        return { del: async () => calls.push(["prune", key, [...ids]]) };
      },
    };
  };
  db.fn = { now: () => "clock-fixture" };
  const connection = {
    async query(sql) {
      calls.push([sql.includes("pg_try_advisory_lock") ? "lock" : "unlock"]);
      return { rows: [{ locked: true }] };
    },
  };
  db.client = {
    acquireConnection: async () => connection,
    releaseConnection: actual => {
      assert.equal(actual, connection);
      calls.push(["release"]);
    },
  };
  const dependencies = {
    "../config/db": db,
    "../config/env": {
      google: {
        driveFolderId: "fixture-root", refreshToken: "fixture",
        clientId: "fixture", clientSecret: "fixture",
      },
    },
    "../models/driveResourceIdModel": {
      async ensure(ids) { calls.push(["identity", Array.from(ids)]); },
      async reconcileMirror() { calls.push(["reconcileIdentity"]); },
    },
    "./driveService": {
      getFileMetadata: async () => ({ name: "Fixtures" }),
      async walkTree() {
        calls.push(["walk"]);
        if (walkError) throw walkError;
        return nodes;
      },
    },
    "../utils/logger": { info() {}, warn() {}, error() {} },
    "../utils/googleOAuthError": { formatGoogleOAuthError: () => "fixture error" },
  };
  const mod = { exports: {} };
  vm.runInNewContext(serviceSource, {
    module: mod,
    require(name) {
      assert.ok(Object.hasOwn(dependencies, name), "unexpected real dependency: " + name);
      return dependencies[name];
    },
  });
  return { runSync: mod.exports.runSync, calls };
}

test("sync reads only reconciliation columns and leaves an unchanged tree untouched", async () => {
  const { runSync, calls } = harness();
  const result = await runSync();
  assert.equal(result.status, "success");
  assert.equal(result.counts.files, 1);
  assert.deepEqual(calls, [
    ["lock"], ["state", "syncing"], ["walk"], ["select", projection], ["identity", ["fixture-root"]], ["reconcileIdentity"],
    ["state", "idle"], ["unlock"], ["release"],
  ]);
});

test("changed siblings retain source order and stale rows prune only after a complete walk", async () => {
  const next = { ...file, driveId: "fixture-next", name: "New item" };
  const { runSync, calls } = harness({
    nodes: [{ ...file, name: "Renamed file" }, next],
    existing: [oldFile, { ...oldFile, drive_id: "fixture-stale" }],
  });
  assert.equal((await runSync()).status, "success");
  const writes = calls.filter(([kind]) => kind === "insert");
  assert.deepEqual(writes.map(([, row]) => [row.drive_id, row.name, row.position]), [
    ["fixture-file", "Renamed file", 0], ["fixture-next", "New item", 1],
  ]);
  assert.deepEqual(calls.filter(([kind]) => kind === "identity"), [["identity", ["fixture-root", "fixture-next"]]]);
  assert.deepEqual(calls.filter(([kind]) => kind === "prune"), [
    ["prune", "drive_id", ["fixture-stale"]],
  ]);
  assert.deepEqual(calls.map(([kind]) => kind), [
    "lock", "state", "walk", "select", "identity", "reconcileIdentity", "insert", "merge", "insert", "merge",
    "prune", "state", "unlock", "release",
  ]);
});

test("an incomplete Drive walk neither reads the catalogue nor rewrites or prunes it", async () => {
  const { runSync, calls } = harness({ walkError: new Error("incomplete fixture walk") });
  assert.equal((await runSync()).status, "error");
  assert.deepEqual(calls, [
    ["lock"], ["state", "syncing"], ["walk"], ["state", "error"], ["unlock"], ["release"],
  ]);
});

test("failed projected reads or upserts never reach pruning and release the lock", async () => {
  for (const fault of ["selectError", "mergeError"]) {
    const { runSync, calls } = harness({
      [fault]: new Error("database fixture fault"),
      existing: [{ ...oldFile, drive_id: "fixture-stale" }],
    });
    assert.equal((await runSync()).status, "error");
    assert.ok(!calls.some(([kind]) => kind === "prune"));
    assert.deepEqual(calls.slice(-3), [["state", "error"], ["unlock"], ["release"]]);
  }
});
