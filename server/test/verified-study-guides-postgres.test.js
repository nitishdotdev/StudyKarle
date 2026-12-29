const assert = require("node:assert/strict");
const { before, after, test } = require("node:test");

if (process.env.DATABASE_URL || !/^studykarle_course_test_[a-z0-9_]+$/i.test(process.env.DB_NAME || "")) {
  throw new Error("Run against a dedicated studykarle_course_test_ database");
}
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "verified_catalog_fixture";
process.env.GOOGLE_DRIVE_FOLDER_ID = "study-guide-root-fixture";

const db = require("../src/config/db");
const app = require("../src/app");
const guides = require("../src/services/verifiedStudyGuides");
const site = "https://www.studykarle.me";
const worksheetPath = "/worksheets/bcs302-cache-mapping.html";
const worksheetUrl = "https://studykarle-backend-4ppc.onrender.com" + worksheetPath;
const worksheetLabel = "Open the printable BCS302 cache-mapping worksheet";
const worksheetHeading = "BCS302 Unit 4 practice: trace direct-mapped cache hits";
const names = {
  "year-2": "Year 2", "sem-3": "Sem 3", "sem-4": "Sem 4", "coa": "COA", "tc": "TC", "ds": "DS", "m4": "M4", "dstl": "DSTL",
  "computer-organization-and-architecture-quantum-pdf": "Computer Organization and Architecture - Quantum.pdf",
  "unit-1-introduction-bitwise-learning-pdf": "Unit 1 - Introduction (Bitwise Learning).pdf",
  "unit-2-notes-pdf": "Unit 2 - Notes.pdf",
  "coa-all-units-multiatoms-pdf": "COA All Units - MultiAtoms.pdf",
};
const fixtures = new Map();
function register(ref) {
  if (!ref || fixtures.has(ref.id)) return;
  register(ref.parent);
  fixtures.set(ref.id, {
    drive_id: ref.id, parent_drive_id: ref.parent?.id || process.env.GOOGLE_DRIVE_FOLDER_ID,
    name: names[ref.slug] || ref.slug, kind: ref.kind,
    mime_type: ref.kind === "folder" ? "application/vnd.google-apps.folder" : ref.format || "application/pdf",
    modified_time: ref.modified || null,
  });
}
for (const { target, sections } of guides.values()) {
  register(target);
  for (const section of sections) for (const [ref] of section.links) register(ref);
}
// Curated Year 1 subjects are index-eligible only when populated.
const physicsGroup = [...guides.values()].find(({ target }) => target.slug === "sem-1-physics-group");
for (const [subject] of physicsGroup.sections[0].links) {
  register({ id: "subject-fixture-child-" + subject.slug, slug: "unit-fixture", parent: subject, kind: "folder" });
}
const { randomUUID } = require("node:crypto");
const mapping = new Map([...fixtures.keys(), process.env.GOOGLE_DRIVE_FOLDER_ID].map(raw => [raw, randomUUID()]));
const opaque = raw => mapping.get(raw);
let server, origin, seeded = false;
before(async () => {
  await db("drive_nodes").insert([...fixtures.values()]);
  await db("drive_resource_ids").insert([...mapping].map(([storage_id, resource_id]) => ({ storage_id, resource_id })));
  seeded = true;
  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => server.once("listening", resolve).once("error", reject));
  origin = "http://127.0.0.1:" + server.address().port;
});
after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  try {
    if (seeded) {
      await db("drive_nodes").whereIn("drive_id", [...fixtures.keys()]).del();
      await db("drive_resource_ids").whereIn("storage_id", [...mapping.keys()]).del();
    }
  } finally {
    await db.destroy();
  }
});
const route = (ref) => "/seo/" + ref.kind.replace("file", "resource") + "/" + opaque(ref.id) + "/" + ref.slug;

test("all verified guides agree in public HTML and metadata, with canonical gated links", async () => {
  assert.equal(guides.size, 11);
  const sitemap = await (await fetch(origin + "/seo/sitemap.xml")).text();
  assert.equal(sitemap.split("<loc>" + site + "/tools/aktu-subject-code-finder</loc>").length - 1, 1);
  let publicWorksheetLinks = 0;
  assert.ok(!sitemap.includes(worksheetPath));
  for (const { target, sections, summary } of guides.values()) {
    const response = await fetch(origin + route(target));
    assert.equal(response.status, 200, target.slug);
    const html = await response.text();
    const url = origin + "/api/public/library/" + (target.kind === "folder" ? "nodes/" : "files/") + opaque(target.id);
    const { data: { seo } } = await (await fetch(url)).json();
    assert.equal(seo.studySections?.length, sections.length, target.slug);
    assert.equal((html.match(/<h1>/g) || []).length, 1);
    assert.ok(html.includes('<link rel="canonical" href="' + site + seo.path + '"'));
    assert.ok(sitemap.includes("<loc>" + site + seo.path + "</loc>"));
    assert.match(html, /content="index, follow/);
    assert.doesNotMatch(html, /drive\.google\.com|googleusercontent\.com|\/api\/drive|\/drive\/file/);
    assert.equal(seo.studySections.filter(s => s.source).length,
      target.kind === "folder" && target.slug !== "sem-1-physics-group" ? 1 : 0);
    for (const section of seo.studySections) {
      if (section.source) {
        const { href, label } = section.source;
        assert.match(href, /^https:\/\/fms\.aktu\.ac\.in\/Resources\/aktu\/pdf\/syllabus\/Syllabus2324\/(?:B\.Tech_2nd_Yr_CSE_v3\.pdf#page=[23467]|Mathematics-III_Mathematics_IV_Mathematics_V\.pdf#page=3)$/);
        assert.ok(html.includes('<a rel="noreferrer" href="' + href + '">' + label + '</a>'));
      }
      assert.ok(html.includes("<h2>" + section.heading + "</h2>"));
      for (const { path, label } of section.links) {
        assert.ok(html.includes('href="' + path + '">' + label + '</a>'), path);
        if (path === worksheetUrl) {
          // The one authored printable is a deliberately noindex static asset,
          // not a public-library item or a bypass for private academic files.
          assert.equal(target.slug, "coa");
          assert.equal(section.heading, worksheetHeading);
          assert.equal(label, worksheetLabel);
          publicWorksheetLinks++;
        } else {
          assert.ok(sitemap.includes("<loc>" + site + path + "</loc>"), path);
        }
      }
    }
    if (summary) {
      assert.ok(html.includes(summary.intro));
      assert.equal((html.match(/>Open File<\/a>/g) || []).length, 1);
      assert.ok(html.indexOf(">Open File<") < html.indexOf('id="file-topics"'));
      assert.equal(seo.extraGraph.find(n => n["@type"] === "LearningResource").description, summary.intro);
      assert.ok(html.includes('/access/guest?resource=' + opaque(target.id) + '">Open File</a>'));
    }
    if (target.kind === "folder") {
      assert.match(html, /href="#folder-contents"[\s\S]+id="folder-contents"/);
    }
    if (target.slug === "sem-1-physics-group") {
      assert.match(html, /<h2>Semester 1 subject notes<\/h2>/);
      assert.equal(seo.studySections[0].links.length, 5);
      assert.ok(!sitemap.includes(opaque("1Ve0eHIATYSsfDBD8iHJqJdG2fZDyuLBR") + "/notes</loc>"));
    }
    if (target.slug === "coa") {
      assert.match(html, /<h1>AKTU Computer Organization and Architecture \(COA, BCS302\) Notes and PYQs<\/h1>/);
      assert.match(html, /BCS302 is Computer Organization and Architecture \(COA\), a Semester 3 theory course/);
      assert.match(html, /BCS352 is the separate COA lab/);
      assert.equal(seo.studySections[0].links.length, 5);
      assert.match(html, /BCS302 Unit 4 practice: trace direct-mapped cache hits[\s\S]+Answer: miss, hit, miss, miss, hit, miss\./);
      assert.doesNotMatch(html, /2025/);
    }
    if (target.slug === "ds") {
      assert.match(html, /BCS301 revision roadmap/);
      assert.match(html, /BCS301 Unit 2 practice: trace a circular queue[\s\S]+Answer: 56, 78, 90, 21 in that order\./);
      assert.ok(html.includes('href="/explore/f/' + opaque("11nTiupTAjO10IvyO4oJL039VWDjGzK2h") + '/quesn">Choose a Data Structures exam paper'));
      assert.doesNotMatch(html, /2022–23/);
    }
    if (target.slug === "quesn") {
      assert.match(html, /2023–24 · BCS301[\s\S]+2022–23 · KCS301/);
      assert.ok(html.includes('href="/explore/f/' + opaque("1jnmNfXj4YcT0m2FO9iR1ypkWo0mMJOI7") + '/ds">Try the original BCS301 circular queue exercise</a>'));
    }
    if (target.slug === "m4") assert.match(html, /BAS303[\s\S]+BAS403[\s\S]+not worked solutions/);
    if (target.slug === "dstl") {
      assert.match(html, /groups and rings in Unit 4/);
      const revision = seo.studySections.find((section) => section.heading === "Revision by topic");
      assert.match(revision?.text ?? "", /Original Unit 1 practice:[^<]+4 and 6 are incomparable/);
      assert.match(html, /Original Unit 1 practice:[^<]+Their meet is 2 \(greatest lower bound\), and their join is 12 \(least upper bound\)\./);
    }
    if (target.slug === "m4") {
      assert.match(html, /Fourier transforms in Module 2/);
      const practice = seo.studySections.find((section) => section.heading === "Mathematics IV Module 1 practice: a first-order PDE");
      assert.match(practice?.text ?? "", /StudyKarle practice example\. This is not a past-paper solution\./);
      assert.match(html, /Mathematics IV Module 1 practice: a first-order PDE[\s\S]+z\(x, y\) = \(y − 2x\)²/);
      assert.equal(practice?.links?.length ?? 0, 0);
    }
    if (target.slug === "tc") assert.match(html, /not past university papers/);
    if (target.slug === "dstl") assert.match(html, /2025–26 · BCS303[\s\S]+2024–25 · BCS303/);
    if (target.slug.includes("quantum")) assert.match(html, /older AKTU KCS302/);
  }
  assert.equal(publicWorksheetLinks, 1);
  const worksheet = await fetch(origin + worksheetPath);
  assert.equal(worksheet.status, 200);
  assert.equal(worksheet.headers.get("x-robots-tag"), "noindex, follow");
  assert.match(await worksheet.text(), /<h1>Trace a direct-mapped cache<\/h1>/);
});

test("old slugs still redirect once, and replaced or moved files cannot inherit a guide", async () => {
  for (const [id, oldSlug, expected] of [
    ["1estzQUfJYkz0I4HCxUfDFk3ZmzfKZmAh", "coa-unit-01-pdf", "unit-1-introduction-bitwise-learning-pdf"],
    ["1dBjTxpPqdgLf6mYrdvKkBEgYo-55UQ1a", "coa-unit-2-notes-pdf", "unit-2-notes-pdf"],
  ]) {
    const res = await fetch(origin + "/seo/resource/" + opaque(id) + "/" + oldSlug, { redirect: "manual" });
    assert.equal(res.status, 301);
    assert.equal(res.headers.get("location"), "/resource/" + opaque(id) + "/" + expected);
    const file = () => db("drive_nodes").where("drive_id", id);
    const original = fixtures.get(id);
    try {
      for (const changed of [{ modified_time: null }, { mime_type: "text/plain" }, { parent_drive_id: "1KzXvmycAnyiAC-Nh25pHwATiubpRErZ9" }]) {
        await file().update({ ...original, ...changed });
        const html = await (await fetch(origin + "/seo/resource/" + opaque(id) + "/" + expected)).text();
        assert.doesNotMatch(html, /<div data-study-guide|id="file-topics"/);
        assert.match(html, /Open File/);
      }
    } finally { await file().update(original); }
  }
});

test("a moved exam paper cannot stay linked under the old subject", async () => {
  const id = "1E900jjD6CU-2hcOeCEDjc0jcIyLZkiGv";
  const file = () => db("drive_nodes").where("drive_id", id);
  try {
    await file().update({ parent_drive_id: "1Cm35XzybZTvWEv1MVezxxnHDtq4e4QLo" });
    const html = await (await fetch(origin + "/seo/folder/" + opaque("1KzXvmycAnyiAC-Nh25pHwATiubpRErZ9") + "/dstl")).text();
    assert.doesNotMatch(html, /2025–26 · BCS303|<h2>DSTL previous-year/);
    assert.match(html, /<h2>Revision by topic/);
  } finally { await file().update(fixtures.get(id)); }
});


test("a related-items lookup failure leaves the existing public catalog available", async (t) => {
  const model = require("../src/models/driveNodeModel");
  const seo = require("../src/services/resourceSeoService");
  const data = await seo.lookup("folder", "1KzXvmycAnyiAC-Nh25pHwATiubpRErZ9");
  t.mock.method(model, "findByIds", async () => { throw new Error("synthetic read error"); });
  assert.deepEqual(await seo.metadataForPage(data), seo.pageMetadata(data));
});
