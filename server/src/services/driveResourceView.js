const ApiError = require("../utils/ApiError");
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function mappedId(storageId, identities) {
  const resourceId = identities.get(storageId);
  if (typeof resourceId !== "string" || !uuidPattern.test(resourceId)) {
    throw new ApiError(503, "Resource identity is not available.");
  }
  return resourceId;
}

// Explicit view only, intended for the coordinated API cutover when all
// related consumers have migrated. There is no raw-ID fallback. This helper
// performs no entitlement check: callers must authorize before view creation.
function resourceView(node, identities) {
  return {
    nodeId: mappedId(node.drive_id, identities),
    parentNodeId: node.parent_drive_id ? mappedId(node.parent_drive_id, identities) : null,
    name: node.name,
    kind: node.kind,
    mimeType: node.mime_type,
    sizeBytes: node.size_bytes == null ? null : Number(node.size_bytes),
    createdTime: node.created_time || null,
    modifiedTime: node.modified_time || null,
    depth: node.depth,
  };
}

function breadcrumbView(ancestors, identities) {
  return ancestors.map(ancestor => ({
    nodeId: mappedId(ancestor.nodeId, identities),
    name: ancestor.name,
  }));
}

module.exports = { mappedId, resourceView, breadcrumbView };
