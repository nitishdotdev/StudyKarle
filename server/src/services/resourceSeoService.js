const env = require("../config/env");
const nodeModel = require("../models/driveNodeModel");
const library = require("./publicLibraryService");
const aktuCatalogContent = require("./aktuCatalogContent");
const ApiError = require("../utils/ApiError");
const guides = require("./verifiedStudyGuides");
const SITE_URL = "https://www.studykarle.me";
const FILE_ACCESS_NOTICE = "You can browse the resource catalog before paying. Protected files require approved StudyKarle access.";
const GENERIC_FILE_SLUG = /^(?:units?-\d|assignments?-\d|combined-notes|question-bank|notes-pdf|important-questions)/;

// Editorial preview for one verified question bank. Do not put questions,
// answer text, or downloadable file URLs into public catalog metadata.
const COA_QUESTION_BANK = {
  nodeId: "1viruRtBUWEFomhTT6oHVqPOS5A9ebbGN",
  slug: "bcs-302-coa-question-bank-updated-pdf",
  subjectId: "1Kc5mrfKnJMuySP2pLy86taQ2DOv5YdGi",
  heading: "AKTU BCS302 COA Question Bank with Solutions",
  description: "Preview all five units in this AKTU Semester 3 COA question bank, from buses and Booth’s algorithm to cache memory, interrupts and DMA.",
  summary: {
    intro: "This 2026–27 Computer Organization and Architecture question bank is for AKTU B.Tech Semester 3 (BCS302). It groups 2-mark and 7-mark practice questions by unit, with a separate solutions section so you can attempt them first.",
    topics: [
      "Unit 1: CPU registers, system buses and bus arbitration.",
      "Unit 2: Computer arithmetic, Booth’s multiplication and floating-point representation.",
      "Unit 3: Instruction cycles, control units and pipeline hazards.",
      "Unit 4: Memory organization, cache mapping and virtual memory.",
      "Unit 5: I/O interfaces, interrupts and DMA.",
    ],
  },
};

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

function isCuratedFolder(editorial, atLibraryRoot, childCount, folders = []) {
  if (editorial?.requiredChildFolderIds) {
    return atLibraryRoot && editorial.requiredChildFolderIds.every(id =>
      folders.some(child => child.nodeId === id && child.slug === aktuCatalogContent[id]?.slug));
  }
  return Boolean(childCount && !editorial?.publicSemesterOnly &&
    (editorial?.parentId || (editorial?.atLibraryRoot && atLibraryRoot)));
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
  // Repeatable filenames such as "Unit 1 Combined Notes.pdf" need a subject
  // in the title, even when the immediate parent is a generic Notes folder.
  const subject = !folder && GENERIC_FILE_SLUG.test(node.slug)
    ? data.ancestors.map((item, index) =>
      editorialFolder({ ...item, kind: "folder" }, data.ancestors[index - 1]?.nodeId)?.label).find(Boolean)
    : null;
  const context = [nearest, semester].filter((name, index, all) => name && all.indexOf(name) === index);
  const locationPhrase = subject ? " for " + subject
    : context.length ? " in " + context.map((name) => name.slice(0, 35)).join(", ") : "";
  const restrictToReviewedRoot = folder && Boolean(aktuCatalogContent[node.nodeId]?.requiredChildFolderIds);
  const inPublicSemester = !restrictToReviewedRoot &&
    (location.some(isSemesterThreeOrFour) || (folder && isSemesterThreeOrFour(node.name)));
  const entry = editorialFolder(node, data.ancestors.at(-1)?.nodeId);
  const editorial = entry?.atLibraryRoot && !data.atLibraryRoot ? null : entry;
  const curated = isCuratedFolder(editorial, data.atLibraryRoot, data.files?.length || data.folders?.length, data.folders);
  const content = inPublicSemester || curated ? editorial : null;
  const fileEditorial = !folder && semester && node.mimeType === "application/pdf" &&
    node.nodeId === COA_QUESTION_BANK.nodeId && node.slug === COA_QUESTION_BANK.slug &&
    data.ancestors.some((item) => item.nodeId === COA_QUESTION_BANK.subjectId)
    ? COA_QUESTION_BANK : null;
  const fileHeading = fileEditorial?.heading || (subject ? node.name + locationPhrase : null);
  const title = (content?.heading || fileEditorial?.heading || node.name.slice(0, 70) + locationPhrase) + " | StudyKarle";
  const description = fileEditorial?.description || (content ? content.answer.replace(/\. .*/, ".") :
    (folder ? "Browse academic resources in " : "Find academic details for ") +
    node.name.slice(0, 90) + locationPhrase + " on StudyKarle.");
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
      name: fileEditorial?.heading || node.name,
      description,
      url,
      encodingFormat: node.mimeType || undefined,
      educationalLevel: location.length ? location.join(" / ") : undefined,
    });
  }
  const folderLabels = Object.fromEntries((data.folders || []).flatMap((child) => {
    const item = editorialFolder(child, node.nodeId);
    const label = item?.listingLabel || item?.label;
    return label ? [[child.nodeId, label]] : [];
  }));
  return {
    path, title, description, breadcrumbItems, extraGraph,
    pageType: content && (inPublicSemester || content.atLibraryRoot) ? "CollectionPage" : "WebPage",
    noindex: !env.seo.indexable || !(inPublicSemester || curated),
    ...(content && { heading: content.heading, answer: content.answer + " " + FILE_ACCESS_NOTICE }),
    ...(Object.keys(folderLabels).length && { folderLabels }),
    ...(!folder && { heading: fileHeading || node.name, accessNotice: FILE_ACCESS_NOTICE }),
    ...(fileEditorial && { fileSummary: fileEditorial.summary }),
  };
}

// Build guides only for HTML and public metadata responses, not thumbnail reads.
// A cross-folder link must still belong to the exact reviewed subject tree.
async function metadataForPage(data) {
  const meta = pageMetadata(data);
  // These reviewed subject folders keep their compact introduction and resource listing.
  // Skip optional study-guide reads and publication in both HTML and guest API metadata.
  if (editorialFolder(data.node, data.ancestors.at(-1)?.nodeId)?.hideStudyGuide) return meta;
  const guide = guides.get(data.node.nodeId);
  if (!guide) return meta;

  const current = new Map();
  let parent;
  for (const ancestor of data.ancestors) {
    current.set(ancestor.nodeId, { ...ancestor, parent, kind: "folder" });
    parent = ancestor.nodeId;
  }
  current.set(data.node.nodeId, { ...data.node, parent });
  for (const child of [...(data.folders || []), ...(data.files || [])]) {
    current.set(child.nodeId, { ...child, parent: data.node.nodeId });
  }

  function matches(ref) {
    const node = current.get(ref.id);
    if (!node || node.kind !== ref.kind || node.slug !== ref.slug || node.parent !== ref.parent?.id) return false;
    if (ref.kind === "file" && (node.mimeType !== (ref.format || "application/pdf") ||
      new Date(node.modifiedTime).getTime() !== Date.parse(ref.modified))) return false;
    return !ref.parent || matches(ref.parent);
  }
  if (!matches(guide.target)) return meta;

  // One bounded metadata lookup at most; no storage or PDF fetch on page load.
  const ids = new Set();
  for (const { links } of guide.sections) {
    for (const [target] of links) {
      for (let ref = target; ref && !current.has(ref.id); ref = ref.parent) ids.add(ref.id);
    }
  }
  if (ids.size) {
    let rows;
    try {
      rows = await nodeModel.findByIds([...ids]);
    } catch {
      // An optional related-items query must not break the original catalog.
      return meta;
    }
    for (const row of rows) {
      current.set(row.drive_id, { ...library.publicNode(row), parent: row.parent_drive_id });
    }
  }

  if (guide.summary) {
    meta.fileSummary = guide.summary;
    meta.description = guide.summary.intro;
    const resource = meta.extraGraph.find((item) => item["@type"] === "LearningResource");
    if (resource) resource.description = meta.description;
  }
  // Hide a section whose wording depends on missing or replaced sources.
  const sections = guide.sections.filter(({ links }) => links.every(([ref]) => matches(ref)));
  if (sections.length) {
    meta.studySections = sections.map(({ heading, text, source, links, worksheet }) => ({
      heading, text, ...(source && { source }),
      links: [...links.map(([ref, label]) => ({ path: resourcePath(current.get(ref.id)), label })), ...(worksheet ? [worksheet] : [])],
    }));
  }
  return meta;
}

async function sitemapResources() {
  const root = env.google.driveFolderId;
  if (!root) return [];
  const rows = await nodeModel.libraryRows(root).orderBy("drive_id");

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
      const editorial = editorialFolder(node, id);
      const allChildren = children.get(row.drive_id) || [];
      const reviewedFolders = editorial?.requiredChildFolderIds ? allChildren
        .filter(child => child.kind === "folder")
        .map(child => ({ nodeId: child.drive_id, slug: library.slug(child.name) })) : undefined;
      const curated = isCuratedFolder(editorial, id === root, allChildren.length, reviewedFolders);
      const restrictToReviewedRoot = folder && Boolean(aktuCatalogContent[node.nodeId]?.requiredChildFolderIds);
      if ((!inPublicSemester || restrictToReviewedRoot) && !curated) continue;
      const rawDate = row.modified_time && new Date(row.modified_time);
      entries.push({
        path: resourcePath(node),
        lastmod: rawDate && Number.isFinite(rawDate.getTime()) ? rawDate.toISOString() : null,
      });
    }
  }
  return entries;
}

const identityModel = require("../models/driveResourceIdModel");
const catalogView = require("./publicCatalogView");

async function resolvePublicId(id) {
  const value = await identityModel.storageIdFor(id);
  if (!value) throw ApiError.notFound("Resource not found");
  return value;
}

async function publicPage(kind, id) {
  const data = await lookup(kind, await resolvePublicId(id));
  const meta = await metadataForPage(data);
  const ids = await identityModel.publicIds([...catalogView.catalogIds(data), ...catalogView.metadataIds(meta)]);
  return { ...catalogView.catalogView(data, ids), seo: catalogView.metadataView(meta, ids) };
}

// Stable public academic discovery names; no caller-controlled storage ID.
// Where a public hierarchy is ambiguous or absent, use truthful search
// instead of guessing which folder belongs to the requested collection.
const academicDestinations = Object.freeze({
  "year-1": { year: 1, label: "Year 1" },
  "year-2": { year: 2, label: "Year 2" },
  "semester-1-physics": { year: 1, label: "Physics Group", slugs: ["sem-1-physics-group"] },
  "semester-2-chemistry": { year: 1, label: "Chemistry Group", slugs: ["sem-2-chemistry-group"] },
  "semester-3": { year: 2, label: "Semester 3", slugs: ["sem-3", "semester-3", "sem-iii", "semester-iii"] },
  "semester-4": { year: 2, label: "Semester 4", slugs: ["sem-4", "semester-4", "sem-iv", "semester-iv"] },
});

async function academicDestination(key) {
  if (!Object.hasOwn(academicDestinations, key)) throw ApiError.notFound("Collection not found");
  const entry = academicDestinations[key];
  const fallback = "/explore/search?q=" + encodeURIComponent(entry.label);
  const root = await library.root();
  const years = root.folders.filter(node => node.academicYear === entry.year);
  if (years.length !== 1) return fallback;
  let target = years[0];
  if (entry.slugs) {
    const year = await lookup("folder", target.nodeId);
    const children = year.folders.filter(node => entry.slugs.includes(node.slug));
    if (children.length !== 1) return fallback;
    target = children[0];
  }
  // Reuse the public membership boundary and opaque ID projection. Never
  // redirect to a raw storage identifier or invent a mapping.
  const page = await lookup("folder", target.nodeId);
  if (entry.slugs ? page.parent?.nodeId !== years[0].nodeId : !page.atLibraryRoot) return fallback;
  const ids = await identityModel.publicIds([page.node.nodeId]);
  return catalogView.projectPath(resourcePath(page.node), ids);
}

async function publicSitemapResources() {
  const entries = await sitemapResources();
  const ids = await identityModel.publicIds(entries.map(item => catalogView.pathId(item.path)).filter(Boolean));
  return entries.map(({ path, lastmod }) => ({ path: catalogView.projectPath(path, ids), lastmod }));
}

module.exports = { lookup, pageMetadata, metadataForPage, resourcePath, sitemapResources,
  publicPage, publicSitemapResources, resolvePublicId, academicDestination };
