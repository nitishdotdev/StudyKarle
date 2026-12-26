const { randomUUID } = require("node:crypto");
const TABLE = "drive_resource_ids";
exports.up = async function (knex) {
  // The configured root may not have a mirror row, especially in an empty
  // library. Mapping is only an identity record, no storage access is granted.
  const rootId = process.env.GOOGLE_DRIVE_FOLDER_ID;
  if (typeof rootId === "string" && rootId.length > 0 && rootId.length <= 200) {
    await knex(TABLE).insert({ storage_id: rootId, resource_id: randomUUID() }).onConflict("storage_id").ignore();
  }
  // The academic hierarchy can retain historical folders separately from
  // the mirror. Backfill only the semantically identified Drive columns.
  for (const table of ["years", "semesters", "subjects", "units"]) {
    let cursor = 0;
    for (;;) {
      const rows = await knex(table).select("id", "drive_folder_id")
        .where("id", ">", cursor).whereNotNull("drive_folder_id")
        .orderBy("id", "asc").limit(250);
      if (!rows.length) break;
      const ids = [...new Set(rows.map(row => row.drive_folder_id).filter(id => typeof id === "string" && id.length > 0 && id.length <= 200))];
      if (ids.length) await knex(TABLE).insert(ids.map(id => ({ storage_id: id, resource_id: randomUUID() }))).onConflict("storage_id").ignore();
      cursor = rows[rows.length - 1].id;
    }
  }
};
exports.down = async function () {};
