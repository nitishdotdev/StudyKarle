const TABLE = "payment_welcome_deliveries";

exports.up = async function (knex) {
  await knex.schema.createTable(TABLE, function (table) {
    table.integer("payment_id").primary().references("id").inTable("payment_requests").onDelete("CASCADE");
    table.integer("user_id").notNullable().references("id").inTable("users").onDelete("CASCADE");
    table.text("kind").notNullable();
    table.text("status").notNullable().defaultTo("queued");
    table.integer("account_version").nullable();
    table.string("nonce", 64).nullable();
    table.string("token_hash", 64).unique();
    table.timestamp("expires_at", { useTz: true }).nullable();
    table.timestamp("consumed_at", { useTz: true }).nullable();
    table.uuid("attempt_id").nullable();
    table.timestamp("last_attempt_at", { useTz: true }).nullable();
    table.timestamp("sent_at", { useTz: true }).nullable();
  });
  await knex.raw("ALTER TABLE ?? ADD CONSTRAINT payment_welcome_kind CHECK (kind IN ('setup', 'existing'))", [TABLE]);
  await knex.raw("ALTER TABLE ?? ADD CONSTRAINT payment_welcome_status CHECK (status IN ('queued', 'sending', 'failed', 'sent'))", [TABLE]);
};

exports.down = async function (knex) {
  await knex.schema.dropTable(TABLE);
};
