const ApiError = require("./ApiError");
const constants = require("../config/constants");

const MAX_DATABASE_ID = 2147483647;
const MAX_BULK_FILES = 50;
const COMMON_FIELDS = ["subjectId", "unitId", "description"];

function positiveId(value, label) {
  let parsed;
  if (typeof value === "number") {
    parsed = value;
  } else if (typeof value === "string" && /^[1-9][0-9]{0,9}$/.test(value)) {
    parsed = Number(value);
  } else {
    throw ApiError.badRequest(label + " must be a positive integer");
  }
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > MAX_DATABASE_ID) {
    throw ApiError.badRequest(label + " must be a positive integer");
  }
  return parsed;
}

function parseFields(input, { single = false, includeActor = false } = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      (Object.getPrototypeOf(input) !== Object.prototype && Object.getPrototypeOf(input) !== null)) {
    throw ApiError.badRequest("Invalid upload metadata");
  }
  const allowed = COMMON_FIELDS.concat(single ? ["title", "status"] : [], includeActor ? ["uploadedBy"] : []);
  if (Object.keys(input).some(key => !allowed.includes(key))) {
    throw ApiError.badRequest("Unexpected upload metadata field");
  }
  const subjectId = positiveId(input.subjectId, "Subject ID");
  const unitId = positiveId(input.unitId, "Unit ID");
  if (input.description !== undefined &&
      (typeof input.description !== "string" || input.description.length > 2000)) {
    throw ApiError.badRequest("Description must be at most 2000 characters");
  }
  const parsed = { subjectId, unitId, description: input.description };
  if (single) {
    if (typeof input.title !== "string" || input.title.trim().length < 2 || input.title.length > 200) {
      throw ApiError.badRequest("Title must be 2-200 characters");
    }
    if (input.status !== undefined && !["draft", "published"].includes(input.status)) {
      throw ApiError.badRequest("Invalid note status");
    }
    parsed.title = input.title.trim();
    if (input.status !== undefined) parsed.status = input.status;
  }
  if (includeActor) parsed.uploadedBy = positiveId(input.uploadedBy, "Administrator ID");
  return parsed;
}

function uploadMetadata(single) {
  return function validateUploadMetadata(req, res, next) {
    try {
      req.body = parseFields(req.body, { single });
      return next();
    } catch (error) {
      return next(error);
    }
  };
}

function checkPdf(file) {
  if (!file || file.mimetype !== "application/pdf" || !Buffer.isBuffer(file.buffer)) {
    throw ApiError.badRequest("A PDF file is required");
  }
  if (!Number.isSafeInteger(file.size) || file.size !== file.buffer.length || file.size > constants.MAX_UPLOAD_BYTES) {
    throw ApiError.badRequest("File exceeds the maximum allowed size or has invalid file metadata");
  }
  if (file.buffer.subarray(0, 5).toString("ascii") !== "%PDF-") {
    throw ApiError.badRequest("The uploaded file is not a valid PDF");
  }
  if (typeof file.originalname !== "string" || !file.originalname.trim() || file.originalname.length > 255) {
    throw ApiError.badRequest("Invalid filename");
  }
  return file;
}

function safePdfFilename(name) {
  if (typeof name !== "string" || name.length > 255) throw ApiError.badRequest("Invalid filename");
  const raw = name.trim().replace(/\.pdf$/i, "")
    .replace(/[\x00-\x1f\x7f/\\]/g, "_")
    .trim();
  let first = 0;
  let last = raw.length;
  while (first < last && raw[first] === ".") first += 1;
  while (last > first && raw[last - 1] === ".") last -= 1;
  const stem = raw.slice(first, Math.min(last, first + 180)).trim();
  if (!stem) throw ApiError.badRequest("Invalid filename");
  return stem + ".pdf";
}

module.exports = { MAX_BULK_FILES, positiveId, parseFields, uploadMetadata, checkPdf, safePdfFilename };
