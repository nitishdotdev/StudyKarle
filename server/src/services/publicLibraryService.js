const driveNodeModel = require("../models/driveNodeModel");
const driveNodeService = require("./driveNodeService");
const env = require("../config/env");
const { classifyYearFolder } = require("./yearScopeService");
const ApiError = require("../utils/ApiError");
const { publicThumbnailUrl } = require("./publicThumbnailDelivery");
const { guestPdfThumbnailEligible } = require("./guestPdfThumbnail");
const { sourceFingerprint } = require("./ownerGuestThumbnail");
const { sharedPublicPdfEligible } = require("./thumbnailService");

function slug(value) {
  return String(value || "resource").toLowerCase().normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "").slice(0, 100) || "resource";
}

function publicNode(node, ancestors = []) {
  const ownerGuestThumbnailKey = sourceFingerprint({ ...node, ancestors });
  return {
    nodeId: node.nodeId || node.drive_id,
    name: node.name,
    kind: node.kind,
    mimeType: node.mimeType || node.mime_type,
    sizeBytes: node.sizeBytes != null ? Number(node.sizeBytes) : node.size_bytes != null ? Number(node.size_bytes) : null,
    modifiedTime: node.modifiedTime || node.modified_time || null,
    depth: node.depth,
    slug: slug(node.name),
    hasCdnThumbnail: node.kind === "file" && !!node.path && !!publicThumbnailUrl({ ...node, ancestors }),
    ...((sharedPublicPdfEligible(node) || guestPdfThumbnailEligible({ ...node, ancestors })) ? { hasGuestThumbnail: true } : {}),
    ...(ownerGuestThumbnailKey ? { ownerGuestThumbnailKey } : {}),
    academicYear: node.kind === "folder" ? classifyYearFolder(node.name) : null,
  };
}

async function decorateListing(data) {
  const ancestors = [...(data.ancestors || []), data.node];
  const folders = (data.folders || []).map((node) => publicNode(node));
  const files = (data.files || []).map((node) => publicNode(node, ancestors));
  return {
    node: publicNode(data.node),
    parent: data.parent ? publicNode(data.parent) : null,
    ancestors: (data.ancestors || []).map(function (a) { return { nodeId: a.nodeId, name: a.name, slug: slug(a.name) }; }),
    folders, files,
  };
}

async function root() { return decorateListing(await driveNodeService.listRoot()); }
async function folder(id) {
  const data = await driveNodeService.listFolder(id);
  if (!data || !data.node || data.node.kind !== "folder") throw ApiError.notFound("Resource not found");
  return {
    ...await decorateListing(data),
    atLibraryRoot: data.node.parentNodeId === env.google.driveFolderId,
  };
}
async function file(id) {
  const data = await driveNodeService.getFile(id);
  // Identifier manipulation (e.g. a folder id sent to the file endpoint) must not return other kinds.
  if (!data || !data.node || data.node.kind !== "file") throw ApiError.notFound("Resource not found");
  return {
    node: publicNode(data.node, [...(data.ancestors || []), ...(data.parent ? [data.parent] : [])]),
    parent: data.parent ? publicNode(data.parent) : null,
    ancestors: (data.ancestors || []).map(function (a) { return { nodeId: a.nodeId, name: a.name, slug: slug(a.name) }; }),
  };
}

async function search(raw) {
  const q = String(raw || "").trim();
  const libraryRoot = env.google.driveFolderId;
  if (!q || !libraryRoot) return [];
  const rows = await driveNodeModel.search(q, { limit: 50, libraryRoot });
  return rows.map(function (row) {
    return Object.assign(publicNode(row), { path: row.path || "" });
  });
}

async function findFile(id) {
  const node = await driveNodeModel.findFileById(id);
  if (!node) throw ApiError.notFound("Resource not found");
  return node;
}

async function projectCatalog(data) {
  const view = require("./publicCatalogView");
  const model = require("../models/driveResourceIdModel");
  return view.catalogView(data, await model.publicIds(view.catalogIds(data)));
}

module.exports = { slug, publicNode, root, folder, file, search, findFile, projectCatalog };
