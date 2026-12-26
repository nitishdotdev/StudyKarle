const noteModel = require("../models/noteModel");
const driveService = require("./driveService");
const unitModel = require("../models/unitModel"); // NEW
const ApiError = require("../utils/ApiError");
const constants = require("../config/constants");

const { parseFields, positiveId, checkPdf, safePdfFilename } = require("../utils/adminUploadInput");

async function verifyUnitBelongsToSubject(unitId, subjectId) {
  const unit = await unitModel.findById(unitId);
  return !!unit && unit.subject_id === subjectId;
}

module.exports = {
  async uploadNote(file, meta, adminId) {
    checkPdf(file);
    meta = parseFields(meta, { single: true });
    adminId = positiveId(adminId, "Administrator ID");

    const validUnit = await verifyUnitBelongsToSubject(
      meta.unitId,
      meta.subjectId
    );
    if (!validUnit) {
      throw ApiError.badRequest(
        "Selected unit does not belong to the selected subject"
      );
    }

    const driveResult = await driveService.uploadFile(
      file.buffer,
      safePdfFilename(meta.title),
      file.mimetype
    );

    const note = await noteModel.create({
      subjectId: meta.subjectId,
      unitId: meta.unitId, // ← now guaranteed present and valid
      title: meta.title,
      description: meta.description,
      driveFileId: driveResult.driveFileId,
      fileType: "pdf",
      sizeBytes: driveResult.sizeBytes,
      status: meta.status || "published",
      uploadedBy: adminId,
    });

    return note;
  },

  async deleteNote(noteId) {
    const note = await noteModel.findRawById(noteId);
    if (!note) {
      throw ApiError.notFound("Note not found");
    }
    await driveService.deleteFile(note.drive_file_id);
    await noteModel.remove(noteId);
  },

  parsePagination(query) {
    const page = Math.max(
      1,
      parseInt(query.page, 10) || constants.PAGINATION.DEFAULT_PAGE
    );
    const rawLimit =
      parseInt(query.limit, 10) || constants.PAGINATION.DEFAULT_LIMIT;
    const limit = Math.min(rawLimit, constants.PAGINATION.MAX_LIMIT);
    const offset = (page - 1) * limit;
    return { page: page, limit: limit, offset: offset };
  },

  buildMeta(page, limit, total) {
    return {
      page: page,
      limit: limit,
      total: total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  },
};
