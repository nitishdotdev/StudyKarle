const { readdirSync } = require("node:fs");
const { join } = require("node:path");

const expected = readdirSync(join(__dirname, "migrations")).filter(name => name.endsWith(".js")).sort();
const shape = {
  drive_resource_ids: { storage_id: "varchar(200)", resource_id: "uuid" },
  admin_upload_operations: {
    id: "uuid", request_key: "varchar(64)", actor_id: "int4", state: "text",
    storage_id: "varchar(200)?", size_bytes: "int8?", note_id: "int4?",
    created_at: "timestamptz", updated_at: "timestamptz"
  }
};

function ledgerProblems(names) {
  const applied = new Set(names);
  return [
    ...(names.length !== applied.size ? ["duplicate migration"] : []),
    ...(names.some(name => !expected.includes(name)) ? ["unrecognized migration"] : []),
    ...expected.filter(name => !applied.has(name)).map(name => "missing " + name)
  ];
}

// No boot-time writes, no customer data in results, one consistent snapshot.
async function checkRelease(db) {
  return db.transaction(async trx => {
    await trx.raw("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY");
    return inspectSchema(trx);
  });
}

async function inspectSchema(trx) {
  await trx.raw("SET LOCAL statement_timeout = '5s'");
  const issues = ledgerProblems(await trx("public.knex_migrations").pluck("name"));
  const locks = await trx("public.knex_migrations_lock").pluck("is_locked");
  if (locks.length !== 1 || locks[0] !== 0) issues.push("migration lock");
  const columns = await trx("information_schema.columns").where("table_schema", "public")
    .whereIn("table_name", Object.keys(shape)).select("table_name", "column_name", "udt_name", "character_maximum_length", "is_nullable");
  for (const [table, fields] of Object.entries(shape)) {
    for (const [field, type] of Object.entries(fields)) {
      const col = columns.find(c => c.table_name === table && c.column_name === field);
      const width = col?.udt_name === "varchar" ? "(" + col.character_maximum_length + ")" : "";
      if (!col || col.udt_name + width + (col.is_nullable === "YES" ? "?" : "") !== type) issues.push(table + "." + field);
    }
  }
  const keys = await trx.raw(`
    SELECT t.relname || '.' || a.attname AS field
    FROM pg_index i JOIN pg_class t ON t.oid = i.indrelid
    JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = i.indkey[0]
    WHERE t.relnamespace = 'public'::regnamespace AND t.relname IN ('drive_resource_ids','admin_upload_operations')
      AND i.indisunique AND i.indisvalid AND i.indimmediate AND i.indpred IS NULL AND i.indnkeyatts = 1`);
  for (const field of ["drive_resource_ids.storage_id", "drive_resource_ids.resource_id",
    "admin_upload_operations.id", "admin_upload_operations.request_key", "admin_upload_operations.storage_id"]) {
    if (!keys.rows.some(row => row.field === field)) issues.push("missing unique key " + field);
  }
  return issues;
}

module.exports = { checkRelease, inspectSchema, ledgerProblems };
