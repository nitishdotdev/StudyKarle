const ApiError = require("../utils/ApiError");
const { mappedId } = require("./driveResourceView");

const { sourceFingerprint, ownerThumbnailEligible } = require("./ownerGuestThumbnail");
const { guestPdfThumbnailEligible } = require("./guestPdfThumbnail");
const { sharedPublicPdfEligible } = require("./thumbnailService");

// Presentation hint only. Public delivery rechecks catalog membership, holds
// and the version-bound receipt, independent of document permissions.
function thumbnailHint(node, uuid) {
  return sharedPublicPdfEligible(node) || guestPdfThumbnailEligible(node) || ownerThumbnailEligible(uuid, sourceFingerprint(node))
    ? { hasGuestThumbnail: true } : {};
}

const mapping = () => require("../models/driveResourceIdModel");

async function resolveApplicationResource(resourceId) {
  const storageId = await mapping().storageIdFor(resourceId);
  if (!storageId) throw ApiError.notFound("Resource not found");
  return storageId;
}

function IDs(nodes, ancestors = []) {
  return [...nodes.filter(Boolean).flatMap(node => [node.nodeId, node.parentNodeId]), ...ancestors.map(a => a.nodeId)]
    .filter(Boolean);
}

function listingNode(node, identities) {
  if (!node) return null;
  return {
    nodeId: mappedId(node.nodeId, identities),
    ...thumbnailHint(node, mappedId(node.nodeId, identities)),
    parentNodeId: node.parentNodeId ? mappedId(node.parentNodeId, identities) : null,
    name: node.name, kind: node.kind, mimeType: node.mimeType,
    sizeBytes: node.sizeBytes ?? null, createdTime: node.createdTime ?? null,
    modifiedTime: node.modifiedTime ?? null, depth: node.depth, path: node.path,
    protected: node.protected, canPreview: node.canPreview, canDownload: node.canDownload,
    accessCode: node.accessCode, previewKind: node.previewKind, previewMimeType: node.previewMimeType,
  };
}

function ancestorsView(rows = [], identities) {
  return rows.map(a => ({ nodeId: mappedId(a.nodeId, identities), name: a.name }));
}

async function listing(data, model = mapping()) {
  const ids = IDs([data.node, data.parent, ...(data.folders || []), ...(data.files || [])], data.ancestors);
  const identities = await model.publicIds(ids);
  return {
    node: listingNode(data.node, identities),
    parent: listingNode(data.parent, identities),
    ancestors: ancestorsView(data.ancestors, identities),
    ...(data.folders && { folders: data.folders.map(node => listingNode(node, identities)) }),
    ...(data.files && { files: data.files.map(node => listingNode(node, identities)) }),
    ...(data.access && { access: {
      protected: data.access.protected, canPreview: data.access.canPreview,
      canDownload: data.access.canDownload, code: data.access.code,
    } }),
  };
}

async function savedFiles(rows, model = mapping()) {
  const identities = await model.publicIds(rows.map(row => row.driveId));
  return rows.map(row => ({
    ...thumbnailHint({ ...row, drive_id: row.driveId }, mappedId(row.driveId, identities)),
    driveId: mappedId(row.driveId, identities), name: row.name,
    size_bytes: row.size_bytes, modified_time: row.modified_time, saved_at: row.saved_at,
    protected: row.protected, canPreview: row.canPreview, canDownload: row.canDownload,
    accessCode: row.accessCode, hasPrivateThumbnail: row.hasPrivateThumbnail,
  }));
}

async function searchHits(rows, model = mapping()) {
  const driveRows = rows.filter(row => row.source === "drive");
  const identities = await model.publicIds(IDs(driveRows, driveRows.flatMap(row => row.ancestors || [])));
  return rows.map(row => {
    const isDrive = row.source === "drive";
    const nodeId = isDrive ? mappedId(row.nodeId, identities) : undefined;
    return {
      ...(isDrive && thumbnailHint({ ...row, parentNodeId: row.parentDriveId }, nodeId)),
      source: row.source, ...(isDrive ? { nodeId } : { id: row.id }),
      title: row.title, kind: row.kind, path: row.path, description: row.description,
      mimeType: row.mimeType, sizeBytes: row.sizeBytes, modifiedTime: row.modifiedTime,
      created_at: row.created_at, page_count: row.page_count,
      href: isDrive ? (row.kind === "folder" ? "/drive/folder/" : "/drive/file/") + nodeId : "/notes/" + row.id,
      academicYear: row.academicYear, fileType: row.fileType, subjectName: row.subjectName,
      semesterLabel: row.semesterLabel, ancestors: isDrive ? ancestorsView(row.ancestors, identities) : [],
      hasPrivateThumbnail: row.hasPrivateThumbnail, protected: row.protected,
      canPreview: row.canPreview, canDownload: row.canDownload, accessCode: row.accessCode,
    };
  });
}

async function activity(rows, model = mapping()) {
  const ids = rows.filter(row => row.resourceType === "drive" && row.pdfId).map(row => row.pdfId);
  const identities = await model.publicIds(ids);
  return rows.map(row => {
    const isDrive = row.resourceType === "drive";
    // Preserve historical titles when a resource is no longer available, but
    // never fall back to its storage identifier.
    const pdfId = isDrive ? (row.pdfId && identities.has(row.pdfId) ? mappedId(row.pdfId, identities) : null) : row.pdfId;
    return {
      id: row.id, userId: row.userId, userName: row.userName, userEmail: row.userEmail,
      activityType: row.activityType, resourceType: row.resourceType, pdfId,
      pdfName: row.pdfName, pdfExists: !!pdfId && row.pdfExists, createdAt: row.createdAt,
    };
  });
}

module.exports = { resolveApplicationResource, listing, savedFiles, searchHits, activity };
