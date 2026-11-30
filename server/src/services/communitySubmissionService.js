const { randomUUID } = require("crypto");
const db = require("../config/db");
const driveService = require("./driveService");
const env = require("../config/env");
const ApiError = require("../utils/ApiError");
const logger = require("../utils/logger");

const DISCARD_STATUSES = ["rejected", "deleted"];
// A reservation row exists while the Drive upload is in flight. Its placeholder id
// cannot equal a real Drive id, and it is never approvable.
const RESERVED_STATUS = "uploading";
const RESERVATION_PREFIX = "reserved-upload-";
const PDF = Buffer.from("%PDF-");
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPG = Buffer.from([0xff, 0xd8, 0xff]);
function starts(buffer, marker) { return buffer && buffer.length >= marker.length && buffer.slice(0, marker.length).equals(marker); }
function sniff(file) {
  if (starts(file.buffer, PDF)) return "application/pdf";
  if (starts(file.buffer, PNG)) return "image/png";
  if (starts(file.buffer, JPG)) return "image/jpeg";
  return null;
}
function cleanName(value) { return String(value || "upload").replace(/[\\/:*?"<>|\x00-\x1f]/g, "_").slice(0, 255); }

async function create(user, title, file) {
  const name = typeof title === "string" ? title.trim() : "";
  if (name.length < 2 || name.length > 255) throw ApiError.badRequest("A notes title between 2 and 255 characters is required.");
  if (!file || !file.buffer || !file.buffer.length) throw ApiError.badRequest("A notes file is required.");
  if (file.size > env.community.maxBytes) throw ApiError.badRequest("The notes file exceeds the community upload size limit.");
  const mime = sniff(file);
  if (!mime || (file.mimetype && file.mimetype !== mime)) throw ApiError.badRequest("Upload a valid PDF, JPEG, or PNG file.");
  const folder = env.google.communityReviewFolderId;
  if (!folder) throw new ApiError(503, "Community uploads are temporarily unavailable.");
  try {
    await driveService.assertPrivateReviewFolder(folder, env.google.driveFolderId);
  } catch (_) {
    throw new ApiError(503, "Community uploads are temporarily unavailable.");
  }

  // Reserve the row before uploading. If the process stops after the Drive write,
  // reconciliation can still find the unreferenced file and remove it.
  const [reservation] = await db("community_submissions").insert({
    user_id: user ? user.id : null, title: name, drive_file_id: RESERVATION_PREFIX + randomUUID(),
    original_filename: cleanName(file.originalname), mime_type: mime, size_bytes: file.size, status: RESERVED_STATUS,
  }).returning("*");

  let uploaded;
  try {
    uploaded = await driveService.uploadFile(file.buffer, cleanName(file.originalname), mime, folder);
  } catch (_) {
    await discardReservation(reservation.id);
    throw new ApiError(503, "Community uploads are temporarily unavailable.");
  }

  try {
    const [row] = await db("community_submissions")
      .where({ id: reservation.id, status: RESERVED_STATUS })
      .update({ drive_file_id: uploaded.driveFileId, status: "pending", updated_at: db.fn.now() })
      .returning("*");
    if (!row) throw new Error("Community upload reservation changed before completion");
    return row;
  } catch (error) {
    // Compensate: remove the Drive file only if it is still the sole item in the review folder.
    // If that fails, the file stays unreferenced and reconciliation removes it after the grace period.
    await compensateUpload(uploaded.driveFileId, folder);
    await discardReservation(reservation.id);
    logger.warn("Community upload compensated after database failure");
    throw new ApiError(503, "Community uploads are temporarily unavailable.");
  }
}

async function discardReservation(id) {
  await db("community_submissions").where({ id, status: RESERVED_STATUS }).del().catch(() => {});
}

async function compensateUpload(driveFileId, folder) {
  try {
    await driveService.deleteQuarantinedFile(driveFileId, folder);
    return true;
  } catch (_) {
    logger.warn("Community upload compensation deferred to reconciliation");
    return false;
  }
}

async function list(status) {
  const query = db("community_submissions").leftJoin("users", "users.id", "community_submissions.user_id")
    .select("community_submissions.*", "users.name as student_name", "users.email as student_email").orderBy("community_submissions.id", "desc");
  if (status) query.where("community_submissions.status", status);
  else query.whereNot("community_submissions.status", RESERVED_STATUS);
  return query;
}
async function update(id, status, note, adminId) {
  if (!["reviewed", "approved", "rejected", "deleted"].includes(status)) throw ApiError.badRequest("Invalid community submission status.");
  const patch = { status, review_note: String(note || "").slice(0, 1000) || null, reviewed_by: adminId, reviewed_at: db.fn.now(), updated_at: db.fn.now() };
  patch.delete_after = DISCARD_STATUSES.includes(status)
    ? db.raw("coalesce(delete_after, ?)", [new Date(Date.now() + env.community.retentionDays * 86400000)])
    : null;
  const rows = await db("community_submissions").where({ id }).update(patch).returning("*");
  if (!rows[0]) throw ApiError.notFound("Community submission not found.");
  return rows[0];
}
async function download(id) {
  const row = await db("community_submissions").where({ id }).first();
  if (!row) throw ApiError.notFound("Community submission not found.");
  return row;
}
module.exports = { create, list, update, download };
