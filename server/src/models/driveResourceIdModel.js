const { randomUUID } = require("node:crypto");
const db = require("../config/db");

const TABLE = "drive_resource_ids";
const BATCH_SIZE = 250;

async function ensure(storageIds, connection = db) {
  const ids = [...new Set(storageIds)];
  for (const id of ids) {
    if (typeof id !== "string" || !id || id.length > 200) {
      throw new TypeError("Invalid resource identity input");
    }
  }
  for (let i = 0; i < ids.length; i += BATCH_SIZE) {
    const batch = ids.slice(i, i + BATCH_SIZE);
    await connection(TABLE).insert(batch.map(storageId => ({
      storage_id: storageId,
      resource_id: randomUUID(),
    }))).onConflict("storage_id").ignore();
  }
}

// Repair any missing mapping (e.g. an interrupted earlier run or a direct
// data import) in bounded chunks before relying on a complete identity index.
async function reconcileMirror(connection = db) {
  let repaired = 0;
  for (;;) {
    const missing = await connection("drive_nodes as node")
      .leftJoin(TABLE + " as mapping", "node.drive_id", "mapping.storage_id")
      .whereNull("mapping.storage_id")
      .orderBy("node.id", "asc").limit(BATCH_SIZE).select("node.drive_id");
    if (!missing.length) break;
    await ensure(missing.map(row => row.drive_id), connection);
    repaired += missing.length;
  }
  return repaired;
}

// Internal translation only; these methods are deliberately not authorization
// checks. Callers still need to verify current library membership and access.
async function publicIds(storageIds, connection = db) {
  const ids = [...new Set(storageIds)];
  const result = new Map();
  for (let i = 0; i < ids.length; i += BATCH_SIZE) {
    const rows = await connection(TABLE).whereIn("storage_id", ids.slice(i, i + BATCH_SIZE))
      .select("storage_id", "resource_id");
    for (const row of rows) result.set(row.storage_id, row.resource_id);
  }
  return result;
}

async function storageIdFor(resourceId, connection = db) {
  if (typeof resourceId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(resourceId)) {
    return null;
  }
  const row = await connection(TABLE).where({ resource_id: resourceId }).first("storage_id");
  return row ? row.storage_id : null;
}

module.exports = { ensure, reconcileMirror, publicIds, storageIdFor };
