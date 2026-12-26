const { randomUUID } = require("node:crypto");

const TABLE = "drive_resource_ids";
const BATCH_SIZE = 250;

exports.up = async function (knex) {
  // Keep the mapping independent of the transient mirror. A resource leaving
  // the current tree and later returning must keep its application identity.
  if (!await knex.schema.hasTable(TABLE)) {
    await knex.schema.createTable(TABLE, table => {
      table.string("storage_id", 200).primary();
      table.uuid("resource_id").notNullable().unique();
    });
  }

  // Keyset pagination avoids reading the full catalog into memory.
  let cursor = 0;
  for (;;) {
    const rows = await knex("drive_nodes").select("id", "drive_id")
      .where("id", ">", cursor).orderBy("id", "asc").limit(BATCH_SIZE);
    if (!rows.length) break;
    await knex(TABLE).insert(rows.map(row => ({
      storage_id: row.drive_id,
      resource_id: randomUUID(),
    }))).onConflict("storage_id").ignore();
    cursor = rows[rows.length - 1].id;
  }
};

// Roll back the application, not issued identities. Keeping this additive
// table makes reapplication safe without invalidating future resource URLs.
exports.down = async function () {};
