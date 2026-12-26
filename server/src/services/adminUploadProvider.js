const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MARKER = "studykarleAdminUploadOperation";

function markerProperties(operationId, rootFolderId) {
  if (typeof operationId !== "string" || !UUID.test(operationId) ||
      typeof rootFolderId !== "string" || !/^[A-Za-z0-9_-]{1,200}$/.test(rootFolderId)) {
    throw new TypeError("Upload operation storage is not configured");
  }
  return { [MARKER]: operationId };
}

function markedUploadQuery(operationId, rootFolderId) {
  markerProperties(operationId, rootFolderId);
  return {
    q: "'" + rootFolderId + "' in parents and trashed = false and mimeType = 'application/pdf' and appProperties has { key='" +
      MARKER + "' and value='" + operationId + "' }",
    pageSize: 2,
    fields: "nextPageToken,files(id,size,mimeType,parents,appProperties,trashed,ownedByMe,sha256Checksum)",
  };
}

// Return only a positively identified, owned, exact-content object in the
// configured root. Missing checksums, multiple matches, or pagination are
// ambiguous; leave the durable operation unresolved rather than guessing.
function selectMarkedUpload(data, operationId, rootFolderId, size, sha256) {
  markerProperties(operationId, rootFolderId);
  if (!data || data.nextPageToken || !Array.isArray(data.files) || data.files.length !== 1) return null;
  const file = data.files[0];
  if (!file || typeof file.id !== "string" || !file.id || file.id.length > 200 ||
      file.trashed !== false || file.ownedByMe !== true || file.mimeType !== "application/pdf" ||
      !Array.isArray(file.parents) || file.parents.length !== 1 || file.parents[0] !== rootFolderId ||
      file.appProperties?.[MARKER] !== operationId || !Number.isSafeInteger(size) || size < 1 ||
      typeof file.size !== "string" || !/^[0-9]+$/.test(file.size) || Number(file.size) !== size ||
      typeof sha256 !== "string" || !/^[a-f0-9]{64}$/.test(sha256) || file.sha256Checksum !== sha256) return null;
  return { driveFileId: file.id, sizeBytes: size };
}

module.exports = { markerProperties, markedUploadQuery, selectMarkedUpload };
