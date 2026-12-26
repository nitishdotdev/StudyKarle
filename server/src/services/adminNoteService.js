const driveService = require("./driveService");
const noteModel = require("../models/noteModel");
const unitModel = require("../models/unitModel"); // NEW
const logger = require("../utils/logger");
const ApiError = require("../utils/ApiError");
const { MAX_BULK_FILES, parseFields, checkPdf, safePdfFilename } = require("../utils/adminUploadInput");

// Drive uploads are network-bound, so a handful of parallel uploads cuts
// bulk-upload wall time dramatically without hammering the Drive API.
const UPLOAD_CONCURRENCY = 3;

async function uploadOne(file, metadata) {
  checkPdf(file);
  const filename = safePdfFilename(file.originalname);
  const driveResult = await driveService.uploadFile(
    file.buffer,
    filename,
    file.mimetype
  );

  const note = await noteModel.create({
    subjectId: metadata.subjectId,
    unitId: metadata.unitId, // ← guaranteed valid
    title: cleanTitle(filename),
    description:
      metadata.description || `Uploaded on ${new Date().toLocaleDateString()}`,
    driveFileId: driveResult.driveFileId,
    fileType: "pdf",
    sizeBytes: driveResult.sizeBytes,
    status: "published",
    uploadedBy: metadata.uploadedBy,
  });

  return {
    id: note.id,
    title: note.title,
    driveFileId: note.drive_file_id,
    sizeBytes: note.size_bytes,
  };
}

async function bulkUploadNotes(files, metadata) {
  const results = {
    success: [],
    failed: [],
  };

  if (!Array.isArray(files) || files.length < 1 || files.length > MAX_BULK_FILES) {
    throw ApiError.badRequest("Invalid bulk upload file count");
  }
  // Validate primitives before the first database or storage operation.
  metadata = parseFields(metadata, { includeActor: true });
  const unit = await unitModel.findById(metadata.unitId);
  if (!unit || unit.subject_id !== metadata.subjectId) {
    throw ApiError.badRequest(
      "Selected unit does not belong to the selected subject"
    );
  }

  for (let i = 0; i < files.length; i += UPLOAD_CONCURRENCY) {
    const batch = files.slice(i, i + UPLOAD_CONCURRENCY);
    const settled = await Promise.all(
      batch.map(async function (file) {
        try {
          return { ok: true, file: file, note: await uploadOne(file, metadata) };
        } catch (err) {
          logger.error("Note upload failed");
          return {
            ok: false,
            file: file,
            error: err?.isOperational === true ? err.message : "Upload failed. Please try again.",
          };
        }
      })
    );

    settled.forEach(function (item) {
      if (item.ok) {
        results.success.push(item.note);
      } else {
        results.failed.push({
          filename: typeof item.file?.originalname === "string" ? item.file.originalname.slice(0, 255) : "File",
          error: item.error,
        });
      }
    });
  }

  return results;
}

function cleanTitle(filename) {
  return filename
    .replace(/\.pdf$/i, "")
    .replace(/[_-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

module.exports = {
  bulkUploadNotes,
};
