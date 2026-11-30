/** Public discovery, guest checkout, community review and feedback. */
exports.up = async function (knex) {
  async function column(table, name, add) {
    if (!(await knex.schema.hasColumn(table, name))) {
      await knex.schema.alterTable(table, add);
    }
  }

  await column("payment_requests", "guest_email", function (table) { table.string("guest_email", 254).nullable().index(); });
  await column("payment_requests", "guest_name", function (table) { table.string("guest_name", 120).nullable(); });
  await column("payment_requests", "requested_drive_id", function (table) { table.string("requested_drive_id", 200).nullable().index(); });
  await column("payment_requests", "provisioning_status", function (table) { table.string("provisioning_status", 24).notNullable().defaultTo("not_required"); });
  await column("payment_requests", "credentials_sent_at", function (table) { table.timestamp("credentials_sent_at").nullable(); });
  await column("payment_requests", "provisioned_at", function (table) { table.timestamp("provisioned_at").nullable(); });
  await knex.raw("ALTER TABLE payment_requests ALTER COLUMN user_id DROP NOT NULL");

  await column("users", "must_change_password", function (table) { table.boolean("must_change_password").notNullable().defaultTo(false); });
  await column("users", "temporary_password_expires_at", function (table) { table.timestamp("temporary_password_expires_at").nullable(); });

  if (!(await knex.schema.hasTable("community_submissions"))) {
    await knex.schema.createTable("community_submissions", function (table) {
      table.increments("id").primary();
      table.integer("user_id").unsigned().nullable().references("id").inTable("users").onDelete("SET NULL");
      table.string("title", 255).notNullable();
      table.string("drive_file_id", 200).notNullable().unique();
      table.string("original_filename", 255).notNullable();
      table.string("mime_type", 80).notNullable();
      table.bigInteger("size_bytes").notNullable();
      table.string("status", 24).notNullable().defaultTo("pending").index();
      table.integer("reviewed_by").unsigned().nullable().references("id").inTable("users").onDelete("SET NULL");
      table.timestamp("reviewed_at").nullable();
      table.text("review_note").nullable();
      table.timestamp("delete_after").nullable().index();
      table.timestamp("created_at").notNullable().defaultTo(knex.fn.now());
      table.timestamp("updated_at").notNullable().defaultTo(knex.fn.now());
    });
  }

  if (!(await knex.schema.hasTable("feedback"))) {
    await knex.schema.createTable("feedback", function (table) {
      table.increments("id").primary();
      table.integer("user_id").unsigned().notNullable().references("id").inTable("users").onDelete("CASCADE");
      table.string("category", 64).notNullable().defaultTo("general");
      table.text("message").notNullable();
      table.integer("rating").nullable();
      table.string("status", 24).notNullable().defaultTo("new").index();
      table.integer("reviewed_by").unsigned().nullable().references("id").inTable("users").onDelete("SET NULL");
      table.timestamp("reviewed_at").nullable();
      table.timestamp("created_at").notNullable().defaultTo(knex.fn.now());
      table.timestamp("updated_at").notNullable().defaultTo(knex.fn.now());
    });
  }
};

exports.down = async function () {
  // Deliberately non-destructive: production submissions and audit history are retained.
};
