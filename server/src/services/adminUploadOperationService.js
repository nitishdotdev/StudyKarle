const { createHash, randomUUID } = require("node:crypto");
const ApiError = require("../utils/ApiError");

function operationKey(file, filename, data, defaultDescription) {
  const fixed = [data.uploadedBy, data.subjectId, data.unitId, data.title,
    data.description || "", !data.description && defaultDescription, data.status, filename, file.mimetype];
  return createHash("sha256").update("admin-note-upload-v1\0")
    .update(JSON.stringify(fixed)).update("\0").update(file.buffer).digest("hex");
}

function createUploadOperationService({ operations, storage }) {
  return async function upload(file, filename, data, { defaultDescription = false } = {}) {
    const { operation, created } = await operations.claim(
      randomUUID(), operationKey(file, filename, data, defaultDescription), data.uploadedBy);
    if (created) {
      let result;
      try {
        result = await storage.uploadFile(file.buffer, filename, file.mimetype);
        if (!result || typeof result.driveFileId !== "string" || !result.driveFileId ||
            result.driveFileId.length > 200 || !Number.isSafeInteger(result.sizeBytes) ||
            result.sizeBytes !== file.buffer.length) throw new Error("Upload result invalid");
      } catch {
        // The upload may have completed remotely. Deliberately refuse another
        // storage write for the same request until ownership is reconciled.
        try { await operations.recordUncertain(operation.id); } catch { /* retain uploading */ }
        throw new ApiError(503, "Upload outcome needs administrator reconciliation.");
      }
      // If recording fails, the durable claim remains. Do not retry the
      // provider write or delete the file, since the result may be ambiguous.
      await operations.rememberStorage(operation.id, result);
    } else if (!["stored", "committed"].includes(operation.state)) {
      throw ApiError.conflict("Upload outcome needs administrator reconciliation.");
    }
    // Commit note + mapping + journal atomically. On uncertain SQL commit a
    // retry reads the persistent state, not a fresh provider upload.
    return operations.commit(operation.id, {
      ...data, description: data.description ||
        (defaultDescription ? "Uploaded on " + new Date(operation.created_at).toLocaleDateString() : null),
    });
  };
}
let service;
module.exports = {
  createUploadOperationService,
  upload: (...args) => {
    if (!service) service = createUploadOperationService({
      operations: require("../models/adminUploadOperationModel"),
      storage: require("./driveService"),
    });
    return service(...args);
  },
};
