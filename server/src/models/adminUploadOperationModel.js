const db = require("../config/db");
const resourceIds = require("./driveResourceIdModel");
const ApiError = require("../utils/ApiError");
const TABLE = "admin_upload_operations";

async function claim(id, key, actorId) {
  const rows = await db(TABLE).insert({
    id, request_key: key, actor_id: actorId, state: "uploading",
  }).onConflict("request_key").ignore().returning("*");
  if (rows.length) return { operation: rows[0], created: true };
  const operation = await db(TABLE).where({ request_key: key, actor_id: actorId }).first();
  if (!operation) throw ApiError.conflict("Upload operation unavailable");
  return { operation, created: false };
}

async function rememberStorage(id, result, { recovered = false } = {}) {
  const rows = await db(TABLE).where({ id }).whereIn("state", recovered ? ["uploading", "storage_uncertain"] : ["uploading"])
    .update({ storage_id: result.driveFileId, size_bytes: result.sizeBytes,
      state: "stored", updated_at: db.fn.now() }).returning("*");
  if (!rows.length) throw ApiError.conflict("Upload operation unavailable");
  return rows[0];
}

async function recordUncertain(id) {
  // A provider exception may occur after creation; never assume no object exists.
  await db(TABLE).where({ id, state: "uploading" })
    .update({ state: "storage_uncertain", updated_at: db.fn.now() });
}

async function commit(id, noteData) {
  return db.transaction(async trx => {
    const op = await trx(TABLE).where({ id }).forUpdate().first();
    if (!op) throw ApiError.conflict("Upload operation unavailable");
    if (op.state === "committed") {
      const note = await trx("notes").where({ id: op.note_id, drive_file_id: op.storage_id }).first();
      if (!note) throw ApiError.conflict("This upload was already processed");
      return note;
    }
    if (op.state !== "stored" || !op.storage_id) {
      throw ApiError.conflict("Upload requires reconciliation");
    }
    // Do not reuse an object that already belongs to another record.
    if (await trx("notes").where({ drive_file_id: op.storage_id }).first("id")) {
      throw ApiError.conflict("Upload requires reconciliation");
    }
    await resourceIds.ensure([op.storage_id], trx);
    const [note] = await trx("notes").insert({
      subject_id: noteData.subjectId, unit_id: noteData.unitId,
      title: noteData.title, description: noteData.description || null,
      drive_file_id: op.storage_id, file_type: "pdf", size_bytes: op.size_bytes,
      status: noteData.status, uploaded_by: op.actor_id,
    }).returning("*");
    await trx(TABLE).where({ id }).update({
      state: "committed", note_id: note.id, updated_at: trx.fn.now(),
    });
    return note;
  });
}

// Bounded internal visibility only; no automatic deletion.
async function listUnresolved(limit = 50) {
  const capped = Number.isSafeInteger(limit) ? Math.min(100, Math.max(1, limit)) : 50;
  return db(TABLE).whereNot("state", "committed")
    .orderBy("updated_at", "asc").orderBy("id", "asc").limit(capped)
    .select("id", "state", "updated_at");
}

module.exports = { claim, rememberStorage, recordUncertain, commit, listUnresolved };
