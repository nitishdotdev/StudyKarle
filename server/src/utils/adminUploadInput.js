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

function checkUploadBudget(files) {
  if (!Array.isArray(files) || files.length < 1 || files.length > MAX_BULK_FILES) {
    throw ApiError.badRequest("Invalid note upload file count");
  }
  let total = 0;
  for (const file of files) {
    if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length > constants.MAX_UPLOAD_BYTES) {
      throw new ApiError(413, "The note upload is too large or invalid.");
    }
    total += file.buffer.length;
    if (total > constants.MAX_UPLOAD_BYTES) {
      throw new ApiError(413, "The combined note upload is too large.");
    }
  }
  return total;
}

function uploadBudget(single) {
  return function validateBudget(req, res, next) {
    try {
      checkUploadBudget(single ? [req.file] : req.files);
      return next();
    } catch (error) { return next(error); }
  };
}

// Bounded structural sanity-check only; never interpret, decompress or render
// PDF objects here. A syntactically plausible PDF may still be malformed.
function hasPlausiblePdfStructure(buffer) {
  if (!/^%PDF-(?:1\.[0-7]|2\.0)(?:\r\n|\r|\n)/.test(buffer.subarray(0, 16).toString("ascii"))) {
    return false;
  }
  const tail = buffer.subarray(Math.max(0, buffer.length - 8192)).toString("latin1");
  const eof = tail.lastIndexOf("%%EOF");
  if (eof < 0 || tail.slice(eof + 5).trim() !== "") return false;
  const start = tail.lastIndexOf("startxref", eof);
  if (start < 0) return false;
  const position = tail.slice(start + 9, eof).trim();
  if (!/^[0-9]{1,10}$/.test(position)) return false;
  const offset = Number(position);
  if (!Number.isSafeInteger(offset) || offset >= buffer.length) return false;
  const prefix = buffer.subarray(offset, offset + 96).toString("ascii");
  return /^xref(?:[ \t\r\n])/.test(prefix) || /^[0-9]{1,10}\s+[0-9]{1,10}\s+obj\b/.test(prefix);
}

function checkPdf(file) {
  if (!file || file.mimetype !== "application/pdf" || !Buffer.isBuffer(file.buffer)) {
    throw ApiError.badRequest("A PDF file is required");
  }
  if (!Number.isSafeInteger(file.size) || file.size !== file.buffer.length || file.size > constants.MAX_UPLOAD_BYTES) {
    throw ApiError.badRequest("File exceeds the maximum allowed size or has invalid file metadata");
  }
  if (!hasPlausiblePdfStructure(file.buffer)) {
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

module.exports = { MAX_BULK_FILES, positiveId, parseFields, uploadMetadata, checkUploadBudget, uploadBudget, checkPdf, safePdfFilename };
