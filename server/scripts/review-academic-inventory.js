"use strict";

// Offline editorial review only. Input: private JSON on stdin. No production
// database, credentials, copied documents, indexing calls or publishing path.
const { createHash } = require("node:crypto");
const { readFileSync } = require("node:fs");
const guides = require("../src/services/verifiedStudyGuides");

const kinds = new Set([
  "theory-paper", "paper-bundle", "practice", "question-bank", "formula-sheet",
  "topic-analysis", "revision-guide", "lecture-notes", "mixed", "unreadable",
]);
const rights = new Set(["unverified", "restricted", "permission-recorded"]);
const hasText = (value) => typeof value === "string" && value.trim().length > 0;
const publicRef = (node) => /^[\w-]+$/.test(node?.nodeId || "") && /^[a-z0-9-]+$/.test(node?.slug || "");
const version = (node, ancestors) => createHash("sha256").update(JSON.stringify([
  ancestors.map((a) => [a.nodeId, a.slug]), node.nodeId, node.slug, node.kind, node.mimeType, node.modifiedTime,
])).digest("hex");

function reviewed(node, revision, evidence) {
  const hold = (status) => ({ status, classification: null, rights: "unverified", examHeaders: [] });
  if (!evidence) return hold("unreviewed");
  if (evidence.version !== revision || !node.mimeType || !Number.isFinite(Date.parse(node.modifiedTime))) {
    return hold("stale");
  }
  if (node.mimeType !== "application/pdf" || !kinds.has(evidence.kind) ||
      !Number.isSafeInteger(evidence.pages) || evidence.pages < 1 ||
      !hasText(evidence.source) || !hasText(evidence.inspection) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(evidence.checked) || !Number.isFinite(Date.parse(evidence.checked)) ||
      new Date(evidence.checked).toISOString().slice(0, 10) !== evidence.checked ||
      !rights.has(evidence.rights) || (evidence.rights === "permission-recorded" && !hasText(evidence.licenseRef))) {
    return hold("incomplete-evidence");
  }
  const headers = evidence.examHeaders ?? [];
  const isExam = ["theory-paper", "paper-bundle"].includes(evidence.kind);
  // A named bank, a handwritten answer or a mixed scan never qualifies by name.
  if (!Array.isArray(headers) || (isExam !== (headers.length > 0)) ||
      (evidence.kind === "theory-paper" && headers.length !== 1) ||
      (evidence.kind === "paper-bundle" && headers.length < 2) ||
      !headers.every((h) => {
        if (!h) return false;
        const match = /^(20\d{2})–(\d{2})$/.exec(h.session);
        return h.header === "university-theory" && /^[A-Z]{2,5}\d{3}[A-Z]?$/.test(h.code) &&
          match && (+match[1] + 1) % 100 === +match[2] &&
          Number.isSafeInteger(h.page) && h.page >= 1 && h.page <= evidence.pages &&
          [1, 2, 3, 4].includes(h.semester);
      }) || new Set(headers.map((h) => h.page)).size !== headers.length) return hold("incomplete-evidence");
  return {
    status: ["mixed", "unreadable"].includes(evidence.kind) ? "needs-review" : "source-checked",
    classification: evidence.kind, rights: evidence.rights,
    examHeaders: headers.map(({ code, session, semester, page }) => ({ code, session, semester, page })),
  };
}

function inventory({ snapshots, reviews = [], sitemap = [] }) {
  if (!Array.isArray(snapshots) || !snapshots.length || !Array.isArray(reviews) || !Array.isArray(sitemap)) {
    throw new Error("Provide public folder snapshots, optional review records and a sitemap URL array");
  }
  const records = new Map();
  const byId = new Map();
  const urls = new Set(sitemap);
  const missing = new Set();
  const parents = new Map();
  for (const evidence of reviews) {
    if (!evidence.nodeId || records.has(evidence.nodeId)) throw new Error("Missing or duplicate review ID");
    records.set(evidence.nodeId, evidence);
  }
  // Resolve ancestors independently, including projects with duplicate names.
  for (const { node, ancestors, files, folders } of snapshots) {
    const lineage = [...ancestors, node];
    if (!lineage.every(publicRef) || !/^year-[12]$/.test(lineage[0].slug) ||
        new Set(lineage.map((a) => a.nodeId)).size !== lineage.length || node.kind !== "folder") {
      throw new Error("Expected a public Year 1 or Year 2 folder lineage");
    }
    for (const child of folders) {
      if (!publicRef(child) || child.kind !== "folder" || parents.has(child.nodeId)) {
        throw new Error("Duplicate or invalid folder relationship");
      }
      parents.set(child.nodeId, { parent: node.nodeId, slug: child.slug });
    }
    for (const entry of [node, ...files]) {
      if (!publicRef(entry) || byId.has(entry.nodeId) || (entry !== node && entry.kind !== "file")) {
        throw new Error("Duplicate or invalid public node");
      }
      const chain = entry === node ? ancestors : lineage;
      const prefix = entry.kind === "file" ? "/resource/" : "/explore/f/";
      const url = "https://www.studykarle.me" + prefix + entry.nodeId + "/" + entry.slug;
      const revision = version(entry, chain);
      const assessment = entry.kind === "file" ? reviewed(entry, revision, records.get(entry.nodeId)) : {};
      byId.set(entry.nodeId, {
        nodeId: entry.nodeId, slug: entry.slug, kind: entry.kind, year: lineage[0].slug,
        path: chain.map((a) => a.slug), parent: chain.at(-1)?.nodeId || null, url,
        listed: urls.has(url), guide: guides.has(entry.nodeId), version: revision, ...assessment,
      });
    }
  }
  for (const [id, expected] of parents) {
    const actual = byId.get(id);
    if (!actual) missing.add(id);
    else if (actual.kind !== "folder" || actual.parent !== expected.parent || actual.slug !== expected.slug) {
      throw new Error("Inconsistent folder lineage");
    }
  }
  for (const { node, ancestors } of snapshots) {
    for (const [i, part] of [...ancestors, node].entries()) {
      const entry = byId.get(part.nodeId);
      if (!entry) missing.add(part.nodeId);
      else if (entry.kind !== "folder" || entry.slug !== part.slug || entry.parent !== (ancestors[i - 1]?.nodeId || null) ||
          (i && !parents.has(part.nodeId))) throw new Error("Inconsistent parent listing");
    }
  }
  return {
    rows: [...byId.values()].sort((a, b) => a.url.localeCompare(b.url)),
    missingFolders: [...missing].sort(),
    unmatchedReviews: [...records.keys()].filter((id) => byId.get(id)?.kind !== "file").sort(),
  };
}

if (require.main === module) {
  const result = inventory(JSON.parse(readFileSync(0, "utf8")));
  process.stdout.write(JSON.stringify(result, null, 2) + "\n");
  if (result.missingFolders.length || result.unmatchedReviews.length ||
      result.rows.some((row) => ["stale", "incomplete-evidence"].includes(row.status))) process.exitCode = 2;
}
module.exports = { inventory };
