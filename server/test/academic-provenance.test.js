"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { inventory } = require("../scripts/review-academic-inventory");

const root = { nodeId: "root", slug: "year-1", kind: "folder" };
const subject = { nodeId: "subject", slug: "physics", kind: "folder" };
const paper = {
  nodeId: "paper", slug: "official-2024-solved-paper-pdf", kind: "file",
  modifiedTime: "2026-11-01T10:00:00.000Z", mimeType: "application/pdf",
};
const rows = (node = paper) => [
  { node: root, ancestors: [], folders: [subject], files: [] },
  { node: subject, ancestors: [root], folders: [], files: [node] },
];
const inspect = (review, snapshots = rows()) =>
  inventory({ snapshots, reviews: review ? [review] : [] }).rows.find((r) => r.nodeId === paper.nodeId);
const header = { header: "university-theory", page: 1, code: "ABC101", session: "2023–24", semester: 1 };
const evidence = {
  nodeId: paper.nodeId, version: inspect().version, source: "Exam header", inspection: "Checked p. 1",
  checked: "2026-12-16", kind: "theory-paper", pages: 2, examHeaders: [header], rights: "unverified",
};

test("a slug or a sitemap entry proves neither contents nor redistribution rights", () => {
  const report = inventory({ snapshots: rows(), sitemap: ["https://www.studykarle.me/resource/paper/" + paper.slug] });
  const entry = report.rows.find((r) => r.kind === "file");
  assert.equal(entry.listed, true);
  assert.equal(entry.status, "unreviewed");
  assert.equal(entry.classification, null);
  assert.equal(entry.rights, "unverified");
  assert.deepEqual(entry.examHeaders, []);
});

test("reviewed academic fields survive without copying text or granting distribution rights", () => {
  const ok = inspect(evidence);
  assert.equal(ok.status, "source-checked");
  assert.equal(ok.rights, "unverified");
  assert.equal(ok.examHeaders[0].code, header.code);
  assert.equal(ok.inspection, undefined);
  assert.equal(inspect({ ...evidence, rights: "permission-recorded" }).status, "incomplete-evidence");
  assert.equal(inspect({ ...evidence, kind: "mixed", examHeaders: [] }).status, "needs-review");
});

test("a moved, renamed, replaced or missing source cannot inherit evidence", () => {
  for (const edit of [{ slug: "new-name" }, { modifiedTime: null }, { modifiedTime: "2026-12-15" }, { mimeType: "text/plain" }]) {
    assert.equal(inspect(evidence, rows({ ...paper, ...edit })).status, "stale");
  }
  const moved = { ...subject, nodeId: "new-subject" };
  const snapshots = rows();
  snapshots[0].folders = [moved];
  snapshots[1].node = moved;
  assert.equal(inspect(evidence, snapshots).status, "stale");
  const report = inventory({ snapshots: [rows()[0]], reviews: [evidence] });
  assert.deepEqual(report.missingFolders, ["subject"]);
  assert.deepEqual(report.unmatchedReviews, ["paper"]);
});

test("do not infer sessions, code, semester or paper type from filenames or banks", () => {
  for (const patch of [
    { source: "" }, { examHeaders: [] }, { kind: "question-bank" }, { kind: "practice" }, { kind: "paper-bundle" },
    ...[{ page: 0 }, { page: 4 }, { header: "internal" }, { semester: 9 }, { code: "unknown" }, { session: "2023–25" }]
      .map((data) => ({ examHeaders: [{ ...header, ...data }] })),
    { kind: "paper-bundle", examHeaders: [header, header] },
  ]) {
    const entry = inspect({ ...evidence, ...patch });
    assert.equal(entry.status, "incomplete-evidence");
    assert.equal(entry.classification, null);
    assert.deepEqual(entry.examHeaders, []);
  }
});

test("reject duplicate evidence, ambiguous parent chains, private paths and content outside the two years", () => {
  assert.throws(() => inventory({ snapshots: rows(), reviews: [evidence, evidence] }), /duplicate review/);
  assert.throws(() => inventory({ snapshots: [...rows(), rows()[0]] }), /Duplicate/);
  assert.throws(() => inventory({ snapshots: rows({ ...paper, slug: "../private" }) }), /invalid public node/);
  const bad = rows();
  bad[1].ancestors = [{ ...root, slug: "year-2" }];
  assert.throws(() => inventory({ snapshots: bad }), /Inconsistent/);
  bad[1].ancestors = [{ ...root, slug: "year-3" }];
  assert.throws(() => inventory({ snapshots: bad }), /Year 1 or Year 2/);
});
