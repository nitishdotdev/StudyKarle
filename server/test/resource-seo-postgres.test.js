const assert = require("node:assert/strict");
const { before, after, test } = require("node:test");

if (process.env.DATABASE_URL || !/^studykarle_course_test_[a-z0-9_]+$/i.test(process.env.DB_NAME || "")) {
  throw new Error("Run against a dedicated studykarle_course_test_ database");
}
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "resource_seo_test_secret";
process.env.GOOGLE_DRIVE_FOLDER_ID = "seo-root-fixture";

const db = require("../src/config/db");
const app = require("../src/app");
const site = "https://www.studykarle.me";
const nodes = [
  ["year-one", "seo-root-fixture", "Year 1"],
  ["physics-group", "year-one", "Sem 1(Physics Group)"],
  ["first-year-notes", "physics-group", "Notes"],
  ["math-one", "first-year-notes", "Maths -1"],
  ["math-one-unit", "math-one", "Unit 1"],
  ["empty-physics", "first-year-notes", "Physics"],
  ["moved-electronics", "physics-group", "Electronics"],
  ["electronics-unit", "moved-electronics", "Unit 1"],
  ["year-two", "seo-root-fixture", "Year 2"],
  ["sem3", "year-two", "Semester 3"],
  ["sem4", "year-two", "Sem IV"],
  ["sem5", "year-two", "Semester 5"],
  ["subject3", "sem3", "Data Structures"],
  ["aktu-coa", "sem3", "COA"],
  ["unit3", "subject3", "Unit 1"],
  ["file3", "unit3", "Notes <script>.pdf", "file"],
  ["subject4", "sem4", "Data Structures"],
  ["unit4", "subject4", "Unit 1"],
  ["file4", "unit4", "Notes <script>.pdf", "file"],
  ["outside-semester", "sem5", "Excluded.pdf", "file"],
  ["detached-sem", "not-the-library", "Semester 3"],
  ["detached-file", "detached-sem", "Detached.pdf", "file"],
];
const catalogIds = {
  "aktu-coa": "1Kc5mrfKnJMuySP2pLy86taQ2DOv5YdGi",
  "year-one": "1UhQBvgWrPLqVmOQDW9w9KjzQ66wo8Ym7",
  "physics-group": "1yMZ9kcDADmkvh5ERadbfzRU1-SlZjSIU",
  "first-year-notes": "1Ve0eHIATYSsfDBD8iHJqJdG2fZDyuLBR",
  "math-one": "18FKz2dsC50Lq0L18oH0Vq_9kgxLZK4tU",
  "empty-physics": "1x4PkCTRuennYa4OZ-C5DMwvRmQIcjmTP",
  "moved-electronics": "1sztG19erDJ6Q2zmar-ffcLC6Q-Gm7VYe",
};
const id = (name) => catalogIds[name] || "seo-fixture-" + name;
const paths = {
  semesterThree: "/explore/f/" + id("sem3") + "/semester-3",
  semesterFour: "/explore/f/" + id("sem4") + "/sem-iv",
  subjectThree: "/explore/f/" + id("subject3") + "/data-structures",
  subjectFour: "/explore/f/" + id("subject4") + "/data-structures",
  unitThree: "/explore/f/" + id("unit3") + "/unit-1",
  unitFour: "/explore/f/" + id("unit4") + "/unit-1",
  fileThree: "/resource/" + id("file3") + "/notes-script-pdf",
  fileFour: "/resource/" + id("file4") + "/notes-script-pdf",
};
let server, origin;

before(async () => {
  await db("drive_nodes").insert(nodes.map(([key, parent, name, kind = "folder"]) => ({
    drive_id: id(key),
    parent_drive_id: parent === "seo-root-fixture" ? parent : id(parent),
    name,
    kind,
    mime_type: kind === "file" ? "application/pdf" : "application/vnd.google-apps.folder",
    modified_time: key === "file3" ? new Date("2026-11-28T12:30:00Z") : null,
  })));

  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => server.once("listening", resolve).once("error", reject));
  origin = "http://127.0.0.1:" + server.address().port;
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  try {
    await db("drive_nodes").whereIn("drive_id", nodes.map(([key]) => id(key))).del();
  } finally {
    await db.destroy();
  }
});

test("sitemap includes Semester 3 and 4 through individual resources with canonical URLs and accurate lastmod", async () => {
  const response = await fetch(origin + "/seo/sitemap.xml");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /application\/xml/);
  const xml = await response.text();
  const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
  for (const path of Object.values(paths)) assert.equal(urls.filter((url) => url === site + path).length, 1);
  assert.ok(xml.includes("<loc>" + site + paths.fileThree + "</loc><lastmod>2026-11-28T12:30:00.000Z</lastmod>"));
  assert.equal(urls.filter((url) => url === site + "/aktu-study-guide").length, 1);
  assert.ok(!xml.includes("detached"));
  assert.ok(!xml.includes("outside-semester"));
  assert.ok(!xml.includes("<lastmod>1970-"));
});

test("folder and file return useful HTML, canonical metadata, structured data and gated links", async () => {
  const folder = await fetch(origin + "/seo/folder/" + id("unit3") + "/unit-1");
  assert.equal(folder.status, 200);
  const folderHtml = await folder.text();
  assert.match(folderHtml, /<h1>Unit 1<\/h1>/);
  assert.ok(folderHtml.includes('href="' + paths.fileThree + '"'));

  const page = await fetch(origin + "/seo" + paths.fileThree);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.equal((html.match(/<h1>/g) || []).length, 1);
  assert.match(html, /<h1>Notes &lt;script&gt;\.pdf<\/h1>/);
  assert.match(html, /<title>Notes &lt;script&gt;\.pdf in Unit 1, Semester 3 \| StudyKarle<\/title>/);
  assert.match(html, /<meta name="description" content="Find academic details for Notes/);
  assert.match(html, /<meta name="robots" content="index, follow/);
  assert.ok(html.includes('rel="canonical" href="' + site + paths.fileThree + '"'));
  assert.ok(html.includes('href="' + paths.subjectThree + '"'));
  assert.ok(html.includes('href="/access/guest?resource=' + id("file3") + '"'));
  for (const [, href] of html.matchAll(/href="([^"]+)"/g)) {
    assert.equal(new URL(href, site).origin, site);
  }
  assert.ok(!html.includes("contentUrl"));
  const graph = JSON.parse(html.match(/type="application\/ld\+json">([^\n]+)<\/script>/)[1])["@graph"];
  assert.deepEqual(graph.map((item) => item["@type"]), ["WebPage", "BreadcrumbList", "LearningResource"]);
  assert.equal(graph[1].itemListElement.at(-1).item, site + paths.fileThree);
  assert.equal(graph[2].url, site + paths.fileThree);

  const alias = await fetch(origin + "/seo/resource/" + id("file3") + "/old-name", { redirect: "manual" });
  assert.equal(alias.status, 301);
  assert.equal(alias.headers.get("location"), paths.fileThree);
});

test("out-of-scope details are noindex and detached or deleted entries return 404", async () => {
  const nonIndexed = await fetch(origin + "/seo/resource/" + id("outside-semester") + "/excluded-pdf");
  assert.equal(nonIndexed.status, 200);
  assert.match(await nonIndexed.text(), /name="robots" content="noindex, nofollow"/);
  const detached = await fetch(origin + "/seo/resource/" + id("detached-file") + "/detached-pdf");
  assert.equal(detached.status, 404);

  await db("drive_nodes").where({ drive_id: id("file4") }).del();
  const deleted = await fetch(origin + "/seo" + paths.fileFour);
  assert.equal(deleted.status, 404);
  assert.equal(deleted.headers.get("x-robots-tag"), "noindex, nofollow");
  const sitemap = await fetch(origin + "/seo/sitemap.xml");
  assert.ok(!(await sitemap.text()).includes(paths.fileFour));
});

test("an editorial subject keeps its existing canonical URL and shares copy across HTML and API", async () => {
  const folderId = id("aktu-coa");
  const canonical = "/explore/f/" + folderId + "/coa";
  const [page, api] = await Promise.all([
    fetch(origin + "/seo/folder/" + folderId + "/coa"),
    fetch(origin + "/api/public/library/nodes/" + folderId),
  ]);
  assert.equal(page.status, 200);
  assert.equal(api.status, 200);
  const { data: { seo } } = await api.json();
  const html = await page.text();
  assert.equal(seo.heading, "AKTU Computer Organization and Architecture (BCS302) Notes");
  assert.equal(seo.path, canonical);
  assert.ok(html.includes("<h1>" + seo.heading + "</h1>"));
  assert.ok(html.includes(seo.answer));
  assert.ok(html.includes('href="/aktu-study-guide"'));
  assert.ok(html.includes('rel="canonical" href="' + site + canonical + '"'));
});

test("reviewed first-year folders enter the sitemap only at their expected location and with material", async () => {
  const folders = [
    ["physics-group", "sem-1-physics-group", true],
    ["math-one", "maths-1", true],
    ["math-one-unit", "unit-1", false],
    ["empty-physics", "physics", false],
    ["moved-electronics", "electronics", false],
  ];
  const sitemap = await fetch(origin + "/seo/sitemap.xml").then((response) => response.text());
  for (const [key, slug, indexed] of folders) {
    const suffix = "/" + id(key) + "/" + slug;
    const page = await fetch(origin + "/seo/folder" + suffix);
    assert.equal(page.status, 200, key);
    const html = await page.text();
    assert.equal(html.includes('name="robots" content="index, follow'), indexed, key);
    assert.equal(sitemap.includes("<loc>" + site + "/explore/f" + suffix + "</loc>"), indexed, key);
    if (key === "math-one") assert.ok(html.includes("<h1>AKTU Engineering Mathematics I Notes</h1>"));
  }
});
