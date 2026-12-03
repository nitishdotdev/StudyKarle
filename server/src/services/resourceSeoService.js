const db = require("../config/db");
const env = require("../config/env");
const nodeModel = require("../models/driveNodeModel");
const library = require("./publicLibraryService");
const aktuCatalogContent = require("./aktuCatalogContent");
const ApiError = require("../utils/ApiError");
const SITE_URL = "https://www.studykarle.me";

function isSemesterThreeOrFour(name) {
  const normalized = String(name || "").trim().toLowerCase().replace(/[_–—-]+/g, " ");
  return /^(?:sem(?:ester)?\.?\s*(?:[34]|iii|iv)|(?:3rd|4th)\s+sem(?:ester)?)(?![a-z0-9])/.test(normalized);
}

function editorialFolder(node, parentId) {
  if (node.kind !== "folder" || !Object.hasOwn(aktuCatalogContent, node.nodeId)) return null;
  const content = aktuCatalogContent[node.nodeId];
  if (content.slug !== node.slug || (content.parentId && content.parentId !== parentId)) return null;
  return content;
}

function isCuratedFolder(editorial, atLibraryRoot, childCount) {
  return Boolean(childCount && (editorial?.parentId || (editorial?.atLibraryRoot && atLibraryRoot)));
}

function resourcePath(node) {
  const prefix = node.kind === "folder" ? "/explore/f/" : "/resource/";
  return prefix + encodeURIComponent(node.nodeId) + "/" + node.slug;
}

async function lookup(kind, id) {
  const root = env.google.driveFolderId;
  if (!root || !/^[A-Za-z0-9_-]{1,200}$/.test(id)) throw ApiError.notFound("Resource not found");

  const page = await (kind === "folder" ? library.folder(id) : library.file(id));
  const topId = page.ancestors[0]?.nodeId || id;
  if (topId !== root) {
    const top = await nodeModel.findById(topId);
    if (top?.parent_drive_id !== root) throw ApiError.notFound("Resource not found");
  }
  return page;
}

function pageMetadata(data) {
  const node = data.node;
  const folder = node.kind === "folder";
  const path = resourcePath(node);
  const url = SITE_URL + path;
  const location = data.ancestors.map((item) => item.name);
  const nearest = location.at(-1);
  const semester = location.find(isSemesterThreeOrFour);
  const context = [nearest, semester].filter((name, index, all) => name && all.indexOf(name) === index);
  const locationPhrase = context.length ? " in " + context.map((name) => name.slice(0, 35)).join(", ") : "";
  const inPublicSemester = location.some(isSemesterThreeOrFour) || (folder && isSemesterThreeOrFour(node.name));
  const entry = editorialFolder(node, data.ancestors.at(-1)?.nodeId);
  const editorial = entry?.atLibraryRoot && !data.atLibraryRoot ? null : entry;
  const curated = isCuratedFolder(editorial, data.atLibraryRoot, data.files?.length || data.folders?.length);
  const content = inPublicSemester || curated ? editorial : null;
  const title = (content?.heading || node.name.slice(0, 70) + locationPhrase) + " | StudyKarle";
  const description = content ? content.answer.replace(/\. .*/, ".") :
    (folder ? "Browse academic resources in " : "Find academic details for ") +
    node.name.slice(0, 90) + locationPhrase + " on StudyKarle.";
  const breadcrumbItems = [
    { name: "Browse Resources", path: "/explore" },
    ...data.ancestors.map((item) => ({ name: item.name, path: resourcePath({ ...item, kind: "folder" }) })),
    { name: node.name, path },
  ];
  const extraGraph = [{
    "@type": "BreadcrumbList",
    "@id": url + "#breadcrumbs",
    itemListElement: breadcrumbItems.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: SITE_URL + item.path,
    })),
  }];
  if (!folder) {
    extraGraph.push({
      "@type": "LearningResource",
      "@id": url + "#resource",
      name: node.name,
      description,
      url,
      encodingFormat: node.mimeType || undefined,
      educationalLevel: location.length ? location.join(" / ") : undefined,
    });
  }
  return {
    path, title, description, breadcrumbItems, extraGraph,
    pageType: content && (inPublicSemester || content.atLibraryRoot) ? "CollectionPage" : "WebPage",
    noindex: !env.seo.indexable || !(inPublicSemester || curated),
    ...(content && { heading: content.heading, answer: content.answer + " You can browse the resource catalog before paying; protected files require approved StudyKarle access." }),
  };
}

async function sitemapResources() {
  const root = env.google.driveFolderId;
  if (!root) return [];
  const { rows } = await db.raw(`
    WITH RECURSIVE library AS (
      SELECT drive_id, parent_drive_id, name, kind, modified_time
      FROM drive_nodes WHERE parent_drive_id = ? AND drive_id <> ?
      UNION
      SELECT child.drive_id, child.parent_drive_id, child.name, child.kind, child.modified_time
      FROM drive_nodes child JOIN library parent ON child.parent_drive_id = parent.drive_id
      WHERE parent.kind = 'folder' AND child.drive_id <> ?
    )
    SELECT * FROM library ORDER BY drive_id
  `, [root, root, root]);

  const children = new Map();
  for (const row of rows) {
    if (!children.has(row.parent_drive_id)) children.set(row.parent_drive_id, []);
    children.get(row.parent_drive_id).push(row);
  }

  const entries = [];
  const queue = [{ id: root, inSemester: false }];
  const seen = new Set([root]);
  for (const { id, inSemester } of queue) {
    for (const row of children.get(id) || []) {
      if (seen.has(row.drive_id)) continue;
      seen.add(row.drive_id);
      const folder = row.kind === "folder";
      const inPublicSemester = inSemester || (folder && isSemesterThreeOrFour(row.name));
      if (folder) queue.push({ id: row.drive_id, inSemester: inPublicSemester });
      const node = { nodeId: row.drive_id, kind: row.kind, slug: library.slug(row.name) };
      const curated = isCuratedFolder(editorialFolder(node, id), id === root, children.get(row.drive_id)?.length);
      if (!inPublicSemester && !curated) continue;
      const rawDate = row.modified_time && new Date(row.modified_time);
      entries.push({
        path: resourcePath(node),
        lastmod: rawDate && Number.isFinite(rawDate.getTime()) ? rawDate.toISOString() : null,
      });
    }
  }
  return entries;
}

module.exports = { lookup, pageMetadata, resourcePath, sitemapResources };
