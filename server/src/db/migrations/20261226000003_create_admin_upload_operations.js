const TABLE = "admin_upload_operations";

exports.up = async function (knex) {
  if (!await knex.schema.hasTable(TABLE)) {
    await knex.schema.createTable(TABLE, table => {
      table.uuid("id").primary();
      table.string("request_key", 64).unique().notNullable();
      table.integer("actor_id").notNullable();
      table.enu("state", ["uploading", "storage_uncertain", "stored", "committed"]).notNullable();
      table.string("storage_id", 200).unique();
      table.bigInteger("size_bytes");
      // Retain operations even after a note is removed; never resurrect it on retry.
      table.integer("note_id");
      table.timestamp("created_at").notNullable().defaultTo(knex.fn.now());
      table.timestamp("updated_at").notNullable().defaultTo(knex.fn.now());
      table.index(["state", "updated_at", "id"]);
    });
  }
};

// Preserve operation ownership across an application rollback/reapplication.
exports.down = async function () {};
