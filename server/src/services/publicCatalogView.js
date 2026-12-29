const ApiError = require("../utils/ApiError");
const { ownerThumbnailEligible } = require("./ownerGuestThumbnail");
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const pathPattern = /^(\/explore\/f\/|\/resource\/)([A-Za-z0-9_-]{1,200})(\/[a-z0-9-]+)$/;
const site = "https://www.studykarle.me";

function mappedId(id, ids) {
  const uuid = ids.get(id);
  if (typeof uuid !== "string" || !uuidPattern.test(uuid)) {
    throw new ApiError(503, "Resource identity is not available.");
  }
  return uuid;
}

function catalogIds(data) {
  return [data.node, data.parent, ...(data.ancestors || []), ...(data.folders || []),
    ...(data.files || []), ...(data.items || [])].filter(Boolean).map(node => node.nodeId);
}

function catalogView(data, ids) {
  function nodeView(node) {
    if (!node) return null;
    const { name, kind, mimeType, sizeBytes, modifiedTime, depth, slug, hasCdnThumbnail, academicYear, path } = node;
    const nodeId = mappedId(node.nodeId, ids);
    return { nodeId, name, kind, mimeType, sizeBytes, modifiedTime,
      depth, slug, hasCdnThumbnail, academicYear, ...(node.hasGuestThumbnail === true || ownerThumbnailEligible(nodeId, node.ownerGuestThumbnailKey) ? { hasGuestThumbnail: true } : {}), ...(path !== undefined && { path }) };
  }
  return {
    ...(data.node && { node: nodeView(data.node) }),
    ...(data.parent !== undefined && { parent: nodeView(data.parent) }),
    ...(data.ancestors && { ancestors: data.ancestors.map(({ nodeId, name, slug }) => ({ nodeId: mappedId(nodeId, ids), name, slug })) }),
    ...(data.folders && { folders: data.folders.map(nodeView) }),
    ...(data.files && { files: data.files.map(nodeView) }),
    ...(data.items && { items: data.items.map(nodeView) }),
    ...(data.atLibraryRoot !== undefined && { atLibraryRoot: data.atLibraryRoot }),
  };
}

function pathId(path) {
  return typeof path === "string" ? pathPattern.exec(path)?.[2] : null;
}
function projectPath(path, ids) {
  const match = typeof path === "string" && pathPattern.exec(path);
  return match ? match[1] + mappedId(match[2], ids) + match[3] : path;
}
function metadataIds(meta) {
  return [meta.path, ...meta.breadcrumbItems.map(item => item.path),
    ...(meta.studySections || []).flatMap(section => section.links.map(link => link.path))]
    .map(pathId).filter(Boolean).concat(Object.keys(meta.folderLabels || {}));
}
function metadataView(meta, ids) {
  const path = projectPath(meta.path, ids);
  const url = site + path;
  const breadcrumbItems = meta.breadcrumbItems.map(({ name, path }) => ({ name, path: projectPath(path, ids) }));
  // Rebuild identifier-bearing JSON-LD rather than forwarding internal graph nodes.
  const graph = [{ "@type": "BreadcrumbList", "@id": url + "#breadcrumbs",
    itemListElement: breadcrumbItems.map((item, index) => ({ "@type": "ListItem", position: index + 1,
      name: item.name, item: site + item.path })) }];
  const file = meta.extraGraph.find(item => item["@type"] === "LearningResource");
  if (file) graph.push({ "@type": "LearningResource", "@id": url + "#resource", name: file.name,
    description: file.description, url, encodingFormat: file.encodingFormat, educationalLevel: file.educationalLevel });
  const { title, description, pageType, noindex, heading, answer, accessNotice, fileSummary } = meta;
  return { path, title, description, breadcrumbItems, extraGraph: graph, pageType, noindex, heading, answer,
    accessNotice, fileSummary,
    ...(meta.folderLabels && { folderLabels: Object.fromEntries(Object.entries(meta.folderLabels)
      .map(([id, label]) => [mappedId(id, ids), label])) }),
    ...(meta.studySections && { studySections: meta.studySections.map(({ heading, text, source, links }) =>
      ({ heading, text, source, links: links.map(({ path, label }) => ({ path: projectPath(path, ids), label })) })) }) };
}

module.exports = { catalogIds, catalogView, metadataIds, metadataView, projectPath, pathId };
