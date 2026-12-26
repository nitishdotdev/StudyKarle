const { randomUUID } = require("node:crypto");
const TABLE = "drive_resource_ids";
const BATCH_SIZE = 250;

// These columns specifically refer to Google Drive storage objects; numeric
// legacy note activity IDs are deliberately excluded from the mapping.
const sources = [
  { table: "drive_nodes", column: "parent_drive_id" },
  { table: "notes", column: "drive_file_id" },
  { table: "payment_requests", column: "requested_drive_id" },
  { table: "pdf_activity", column: "pdf_id", driveActivityOnly: true },
];

exports.up = async function (knex) {
  for (const source of sources) {
    let cursor = 0;
    for (;;) {
      const query = knex(source.table).select("id", source.column + " as storage_id")
        .where("id", ">", cursor).whereNotNull(source.column)
        .orderBy("id", "asc").limit(BATCH_SIZE);
      if (source.driveActivityOnly) query.where("resource_type", "drive");
      const rows = await query;
      if (!rows.length) break;
      // Empty legacy values are not usable resource references; never map
      // them or invent a mapping for unrelated text or numeric note IDs.
      const ids = [...new Set(rows.map(row => row.storage_id).filter(id => typeof id === "string" && id.length > 0))];
      if (ids.length) {
        await knex(TABLE).insert(ids.map(storageId => ({
          storage_id: storageId, resource_id: randomUUID(),
        }))).onConflict("storage_id").ignore();
      }
      cursor = rows[rows.length - 1].id;
    }
  }
};

// Keep stable references for historical records across application rollback.
exports.down = async function () {};
