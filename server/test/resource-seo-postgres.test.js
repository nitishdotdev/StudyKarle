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
const yearTwoSubjects = [
  ["1Kc5mrfKnJMuySP2pLy86taQ2DOv5YdGi", "sem3", "COA", "BCS302"],
  ["18FebVpWpdxpbog3IV_gJfNAuJQtfM-CL", "sem3", "CS", "BCC301"],
  ["1jnmNfXj4YcT0m2FO9iR1ypkWo0mMJOI7", "sem3", "DS", "BCS301"],
  ["1KzXvmycAnyiAC-Nh25pHwATiubpRErZ9", "sem3", "DSTL", "BCS303"],
  ["13wdKBRXiQQdzI3KcxXY_38zPyGcHl_eX", "sem3", "M4", "Mathematics IV"],
  ["1rohugsK83exC5W9gprCo9iaf5r3ySxBE", "sem3", "UHV", "BVE301"],
  ["1zfpt6CtOVJs8-DtnciJFh1-VBzOcq3IA", "sem3", "WD", "BCS353"],
  ["18yYQVCZELq0rpBS-Q8tSyyaQ9qKqq6Eb", "sem4", "Python", "BCC402"],
  ["1HOjhytk5gfPaQOjpswrrxldufJp1VVzk", "sem4", "SI", "BOE405"],
  ["17sI9GHU7Jqm17T2JRdxVdwLwcxNhoATL", "sem4", "TC", "BAS401"],
];
const nodes = [
  ["year-one", "seo-root-fixture", "Year 1"],
  ["other-year-one", "seo-root-fixture", "Year 1"],
  ["other-year-one-child", "other-year-one", "Notes"],
  ["chemistry-group", "year-one", "Sem 2(Chemistry Group)"],
  ["physics-group", "year-one", "Sem 1(Physics Group)"],
  ["first-year-notes", "physics-group", "Notes"],
  ["math-one", "first-year-notes", "Maths -1"],
  ["math-one-unit", "math-one", "Unit 1"],
  ["empty-physics", "first-year-notes", "Physics"],
  ["moved-electronics", "physics-group", "Electronics"],
  ["electronics-unit", "moved-electronics", "Unit 1"],
  ["soft-skills", "first-year-notes", "Soft Skills"],
  ["soft-skills-notes", "soft-skills", "Notes.pdf", "file"],
  ["year-two", "seo-root-fixture", "Year 2"],
  ["other-year-two", "seo-root-fixture", "Year 2"],
  ["year-three", "seo-root-fixture", "Year 3"],
  ["year-three-notes", "year-three", "Notes"],
  ["sem3", "year-two", "Semester 3"],
  ["sem4", "year-two", "Sem IV"],
  ["sem5", "year-two", "Semester 5"],
  ["subject3", "sem3", "Data Structures"],
  ...yearTwoSubjects.map(([subject, semester, name]) => [subject, semester, name]),
  ...yearTwoSubjects.map(([subject]) => [subject + "-notes", subject, "Notes.pdf", "file"]),
  ["tc-notes", "17sI9GHU7Jqm17T2JRdxVdwLwcxNhoATL", "Notes"],
  ["tc-unit-wise", "tc-notes", "Y"],
  ["tc-unit-one", "tc-unit-wise", "Unit 1 - Fundamentals of Communication.pdf", "file"],
  ...[2, 3, 4, 5].map((unit) => ["tc-unit-" + unit, "tc-unit-wise", "Unit " + unit + " TC.pdf", "file"]),
  ["unit3", "subject3", "Unit 1"],
  ["file3", "unit3", "Notes <script>.pdf", "file"],
  ["subject4", "sem4", "Data Structures"],
  ["unit4", "subject4", "Unit 1"],
  ["file4", "unit4", "Notes <script>.pdf", "file"],
  ["coa-question-bank", "1Kc5mrfKnJMuySP2pLy86taQ2DOv5YdGi", "BCS-302 COA Question Bank (Updated).pdf", "file"],
  ["same-name-bank", "1Kc5mrfKnJMuySP2pLy86taQ2DOv5YdGi", "BCS-302 COA Question Bank (Updated).pdf", "file"],
  ["outside-semester", "sem5", "Excluded.pdf", "file"],
  ["detached-sem", "not-the-library", "Semester 3"],
  ["detached-file", "detached-sem", "Detached.pdf", "file"],
];
const catalogIds = {
  "coa-question-bank": "1viruRtBUWEFomhTT6oHVqPOS5A9ebbGN",
  "tc-notes": "1nFzd_gO2j1yqrfL-7v09ciHdpqHBuLZg",
  "tc-unit-wise": "1YBNnw3ovnCEfrqdSrYIl1MEoOGq5oSRQ",
  "year-two": "1v9GjQnJAO9pxnT7vIA53u4iqxpzhp_oc",
  "year-one": "1UhQBvgWrPLqVmOQDW9w9KjzQ66wo8Ym7",
  "chemistry-group": "1JQ6t2kwySe4a0qv8evcWhdvrvG5s_97T",
  "physics-group": "1yMZ9kcDADmkvh5ERadbfzRU1-SlZjSIU",
  "first-year-notes": "1Ve0eHIATYSsfDBD8iHJqJdG2fZDyuLBR",
  "math-one": "18FKz2dsC50Lq0L18oH0Vq_9kgxLZK4tU",
  "empty-physics": "1x4PkCTRuennYa4OZ-C5DMwvRmQIcjmTP",
  "moved-electronics": "1sztG19erDJ6Q2zmar-ffcLC6Q-Gm7VYe",
  "soft-skills": "1LRoooDid1l6tO1a05tYhCkSu-pElJzBK",
};
const storageId = (name) => catalogIds[name] || (yearTwoSubjects.some(([subject]) => subject === name) ? name : "seo-fixture-" + name);
const { randomUUID } = require("node:crypto");
const mapping = new Map([...nodes.map(([key]) => storageId(key)), "seo-root-fixture"].map(raw => [raw, randomUUID()]));
const id = name => mapping.get(storageId(name));
const paths = {
  yearTwo: "/explore/f/" + id("year-two") + "/year-2",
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
    drive_id: storageId(key),
    parent_drive_id: parent === "seo-root-fixture" ? parent : storageId(parent),
    name,
    kind,
    mime_type: kind === "file" ? "application/pdf" : "application/vnd.google-apps.folder",
    modified_time: key === "file3" ? new Date("2026-11-28T12:30:00Z") : null,
  })));

  await db("drive_resource_ids").insert([...mapping].map(([storage_id, resource_id]) => ({ storage_id, resource_id })));

  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => server.once("listening", resolve).once("error", reject));
  origin = "http://127.0.0.1:" + server.address().port;
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  try {
    await db("drive_nodes").whereIn("drive_id", nodes.map(([key]) => storageId(key))).del();
    await db("drive_resource_ids").whereIn("storage_id", [...mapping.keys()]).del();
  } finally {
    await db.destroy();
  }
});

test("stable academic destinations preserve canonical UUID navigation without guessing duplicates", async () => {
  const redirect = async (key) => fetch(origin + "/seo/academic/" + key, { redirect: "manual" });
  const duplicate = await redirect("year-2");
  assert.equal(duplicate.status, 302);
  assert.equal(duplicate.headers.get("location"), "/explore/search?q=Year%202");
  assert.equal(duplicate.headers.get("cache-control"), "no-store");
  assert.equal((await redirect("not-a-collection")).status, 404);
  await db("drive_nodes").where({ drive_id: storageId("other-year-two") }).update({ name: "Other collection" });
  try {
    for (const [key, expected] of [["year-2", paths.yearTwo], ["semester-3", paths.semesterThree], ["semester-4", paths.semesterFour]]) {
      const response = await redirect(key);
      assert.equal(response.status, 302);
      assert.equal(response.headers.get("location"), expected);
      assert.equal(response.headers.get("cache-control"), "no-store");
    }
    await db("drive_nodes").where({ drive_id: storageId("sem5") }).update({ name: "Semester 3" });
    try {
      assert.equal((await redirect("semester-3")).headers.get("location"), "/explore/search?q=Semester%203");
    } finally {
      await db("drive_nodes").where({ drive_id: storageId("sem5") }).update({ name: "Semester 5" });
    }
    await db("drive_nodes").where({ drive_id: storageId("sem4") }).update({ name: "Other semester" });
    try {
      assert.equal((await redirect("semester-4")).headers.get("location"), "/explore/search?q=Semester%204");
    } finally {
      await db("drive_nodes").where({ drive_id: storageId("sem4") }).update({ name: "Sem IV" });
    }
  } finally {
    await db("drive_nodes").where({ drive_id: storageId("other-year-two") }).update({ name: "Year 2" });
  }
  assert.equal((await redirect("semester-1-physics")).headers.get("location"), "/explore/search?q=Physics%20Group");
  await db("drive_nodes").where({ drive_id: storageId("other-year-one") }).update({ name: "Other collection" });
  try {
    for (const [key, name, slug] of [["year-1", "year-one", "year-1"], ["semester-1-physics", "physics-group", "sem-1-physics-group"], ["semester-2-chemistry", "chemistry-group", "sem-2-chemistry-group"]]) {
      const response = await redirect(key);
      assert.equal(response.status, 302);
      assert.equal(response.headers.get("location"), "/explore/f/" + id(name) + "/" + slug);
    }
  } finally {
    await db("drive_nodes").where({ drive_id: storageId("other-year-one") }).update({ name: "Year 1" });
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
  assert.ok(!urls.includes(site + "/aktu-study-guide"));
  assert.ok(urls.includes(site + "/explore"));
  assert.ok(!urls.includes(site + "/dashboard"));
  for (const [subjectId, , name] of yearTwoSubjects) {
    const canonical = site + "/explore/f/" + id(subjectId) + "/" + name.toLowerCase();
    assert.equal(urls.filter((url) => url === canonical).length, 1, name);
  }
  assert.ok(!xml.includes("detached"));
  assert.ok(!xml.includes("outside-semester"));
  assert.ok(!xml.includes("<lastmod>1970-"));
});

test("folder and file return useful HTML, canonical metadata, structured data and gated links", async () => {
  const folder = await fetch(origin + "/seo/folder/" + id("unit3") + "/unit-1");
  assert.equal(folder.status, 200);
  assert.equal((await fetch(origin + "/seo/folder/" + storageId("unit3") + "/unit-1")).status, 404);
  const folderHtml = await folder.text();
  assert.match(folderHtml, /<h1>Unit 1<\/h1>/);
  assert.ok(folderHtml.includes('href="' + paths.fileThree + '"'));

  const page = await fetch(origin + "/seo" + paths.fileThree);
  assert.equal(page.status, 200);
  assert.equal(page.headers.get("x-robots-tag"), null);
  const html = await page.text();
  assert.ok(!html.includes(storageId("file3")));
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
  assert.equal(alias.headers.get("x-robots-tag"), null);
});

test("only the selected COA PDF gets a public unit guide in HTML and API metadata", async () => {
  const fileId = id("coa-question-bank");
  const slug = "bcs-302-coa-question-bank-updated-pdf";
  const path = "/resource/" + fileId + "/" + slug;
  const response = await fetch(origin + "/seo" + path);
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /<h1>AKTU BCS302 COA Question Bank with Solutions<\/h1>/);
  assert.ok(html.includes('rel="canonical" href="' + site + path + '"'));
  assert.ok(html.includes('href="/access/guest?resource=' + fileId + '"'));
  assert.match(html, /Protected files require approved StudyKarle access/);
  assert.doesNotMatch(html, /drive\.google\.com|contentUrl/);

  const api = await fetch(origin + "/api/public/library/files/" + fileId);
  assert.equal(api.status, 200);
  const { data: { seo } } = await api.json();
  assert.equal(seo.fileSummary.topics.length, 5);
  for (const [index, topic] of seo.fileSummary.topics.entries()) {
    assert.ok(topic.startsWith("Unit " + (index + 1) + ":"));
    assert.ok(html.includes(topic), "HTML and client metadata must match");
  }

  const other = await fetch(origin + "/api/public/library/files/" + id("same-name-bank"));
  assert.equal(other.status, 200);
  assert.equal((await other.json()).data.seo.fileSummary, undefined);
});

test("out-of-scope details are noindex and detached or deleted entries return 404", async () => {
  const nonIndexed = await fetch(origin + "/seo/resource/" + id("outside-semester") + "/excluded-pdf");
  assert.equal(nonIndexed.status, 200);
  assert.equal(nonIndexed.headers.get("x-robots-tag"), "noindex, nofollow");
  assert.match(await nonIndexed.text(), /name="robots" content="noindex, nofollow"/);
  const nonIndexedAlias = await fetch(origin + "/seo/resource/" + id("outside-semester") + "/prior-slug", { redirect: "manual" });
  assert.equal(nonIndexedAlias.status, 301);
  assert.equal(nonIndexedAlias.headers.get("x-robots-tag"), "noindex, nofollow");
  const detached = await fetch(origin + "/seo/resource/" + id("detached-file") + "/detached-pdf");
  assert.equal(detached.status, 404);
  assert.equal((await fetch(origin + "/api/public/library/nodes/" + id("detached-sem"))).status, 404);
  assert.equal((await fetch(origin + "/api/public/library/files/" + id("detached-file"))).status, 404);
  const detachedSearch = await fetch(origin + "/api/public/library/search?q=Detached").then((response) => response.json());
  assert.deepEqual(detachedSearch.data.items, []);
  const publicSearch = await fetch(origin + "/api/public/library/search?q=Data%20Structures").then((response) => response.json());
  assert.ok(publicSearch.data.items.some((item) => item.nodeId === id("subject3")));

  await db("drive_nodes").where({ drive_id: storageId("file4") }).del();
  const deleted = await fetch(origin + "/seo" + paths.fileFour);
  assert.equal(deleted.status, 404);
  assert.equal((await fetch(origin + "/api/public/library/files/" + id("file4"))).status, 404);
  assert.equal(deleted.headers.get("x-robots-tag"), "noindex, nofollow");
  const sitemap = await fetch(origin + "/seo/sitemap.xml");
  assert.ok(!(await sitemap.text()).includes(paths.fileFour));
});

test("semester links identify reviewed subjects and generic file titles carry subject context", async () => {
  const semester = await fetch(origin + "/seo/folder/" + id("sem3") + "/semester-3").then((response) => response.text());
  const first = yearTwoSubjects[0][0];
  const second = yearTwoSubjects[1][0];
  assert.ok(semester.includes('href="/explore/f/' + id(first) + '/coa">Computer Organization and Architecture (COA, BCS302)</a>'));
  const { data: { seo: semesterSeo } } = await fetch(origin + "/api/public/library/nodes/" + id("sem3")).then((response) => response.json());
  assert.equal(semesterSeo.folderLabels[id(second)], "Cyber Security (BCC301)");
  const titles = [];
  for (const subject of [first, second]) {
    const fileId = id(subject + "-notes");
    const page = await fetch(origin + "/seo/resource/" + fileId + "/notes-pdf").then((response) => response.text());
    const { data: { seo } } = await fetch(origin + "/api/public/library/files/" + fileId).then((response) => response.json());
    assert.equal(seo.heading, "Notes.pdf for " + semesterSeo.folderLabels[id(subject)]);
    assert.ok(page.includes("<h1>" + seo.heading + "</h1>"));
    assert.ok(page.includes(seo.accessNotice));
    assert.ok(page.includes('rel="canonical" href="' + site + seo.path + '"'));
    titles.push(seo.title);
  }
  assert.notEqual(titles[0], titles[1]);
});

test("the Year 2 collection and every subject share metadata and crawlable listings across HTML and API", async () => {
  const collections = [
    [id("year-two"), "year-2", "AKTU B.Tech 2nd Year Notes, PYQs & Study Materials", [paths.semesterThree, paths.semesterFour]],
    ...yearTwoSubjects.map(([subject, , name, code]) => [
      id(subject), name.toLowerCase(), code, ["/resource/" + id(subject + "-notes") + "/notes-pdf"],
    ]),
  ];
  const titles = new Set();
  const descriptions = new Set();
  for (const [folderId, slug, expected, links] of collections) {
    const [page, api] = await Promise.all([
      fetch(origin + "/seo/folder/" + folderId + "/" + slug),
      fetch(origin + "/api/public/library/nodes/" + folderId),
    ]);
    assert.equal(page.status, 200, slug);
    assert.equal(api.status, 200, slug);
    const { data: { seo } } = await api.json();
    const html = await page.text();
    const canonical = site + "/explore/f/" + folderId + "/" + slug;
    const escape = (value) => value.replaceAll("&", "&amp;");
    assert.ok(seo.heading.includes(expected), slug);
    assert.equal(site + seo.path, canonical);
    assert.equal(seo.noindex, false);
    assert.equal(page.headers.get("x-robots-tag"), null);
    assert.match(html, /name="robots" content="index, follow, max-image-preview:large"/);
    assert.match(html, /<div id="root" data-catalog-path="[^"]+" data-catalog-heading="[^"]+" data-catalog-answer="[^"]+"><div class="catalog-fallback">/);
    assert.match(html, /\.catalog-fallback h1\{[^}]*font-size:28px[^}]*line-height:36px/);
    assert.equal((html.match(/<h1>/g) || []).length, 1);
    assert.ok(html.includes("<h1>" + escape(seo.heading) + "</h1>"));
    assert.ok(html.includes(escape(seo.answer)));
    assert.match(seo.answer, /Protected files require approved StudyKarle access/);
    if (["ds", "coa", "dstl"].includes(slug)) {
      assert.ok(seo.title.includes(slug.toUpperCase()), slug);
      assert.ok(seo.title.includes("PYQs"), slug);
    }
    assert.ok(html.includes('rel="canonical" href="' + canonical + '"'));
    assert.ok(html.includes("<title>" + escape(seo.title) + "</title>"));
    for (const network of ["og", "twitter"]) {
      assert.ok(html.includes(network + ':title" content="' + escape(seo.title) + '"'));
      assert.ok(html.includes(network + ':description" content="' + escape(seo.description) + '"'));
    }
    const graph = JSON.parse(html.match(/type="application\/ld\+json">([^\n]+)<\/script>/)[1])["@graph"];
    assert.equal(graph[0]["@type"], "CollectionPage");
    assert.equal(graph[0]["@type"], seo.pageType);
    assert.equal(graph[0].url, canonical);
    assert.equal(graph[0].description, seo.description);
    assert.equal(graph[0].breadcrumb["@id"], graph[1]["@id"]);
    assert.deepEqual(graph.slice(1), seo.extraGraph);
    for (const path of links) assert.ok(html.includes('href="' + path + '"'), path);
    titles.add(seo.title);
    descriptions.add(seo.description);
  }
  assert.equal(titles.size, collections.length);
  assert.equal(descriptions.size, collections.length);
});

test("only the reviewed Year 2 folder gains eligibility among the Year 2 aliases, at its expected library position", async () => {
  const canonical = "/seo/folder/" + id("year-two") + "/year-2";
  const folders = [
    [id("other-year-one"), "year-1"],
    [id("other-year-two"), "year-2"],
    [id("year-three"), "year-3"],
  ];
  for (const [folderId, slug] of folders) {
    const suffix = "/" + folderId + "/" + slug;
    const page = await fetch(origin + "/seo/folder" + suffix);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /name="robots" content="noindex, nofollow"/);
    const sitemap = await fetch(origin + "/seo/sitemap.xml").then((response) => response.text());
    assert.ok(!sitemap.includes("/explore/f" + suffix));
  }
  const alias = await fetch(origin + canonical.replace(/year-2$/, "old-slug"), { redirect: "manual" });
  assert.equal(alias.status, 301);
  assert.equal(alias.headers.get("location"), paths.yearTwo);

  await db("drive_nodes").where({ drive_id: storageId("year-two") }).update({ parent_drive_id: storageId("year-three") });
  try {
    const moved = await fetch(origin + canonical);
    assert.equal(moved.status, 200);
    assert.match(await moved.text(), /name="robots" content="noindex, nofollow"/);
    const sitemap = await fetch(origin + "/seo/sitemap.xml").then((response) => response.text());
    assert.ok(!sitemap.includes(paths.yearTwo));
  } finally {
    await db("drive_nodes").where({ drive_id: storageId("year-two") }).update({ parent_drive_id: "seo-root-fixture" });
  }
});

test("reviewed first-year folders enter the sitemap only at their expected location and with material", async () => {
  const folders = [
    ["physics-group", "sem-1-physics-group", true],
    ["math-one", "maths-1", true],
    ["soft-skills", "soft-skills", true],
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

test("the existing TC unit notes folder has a descriptive title without expanding index eligibility", async () => {
  const notesId = id("tc-notes");
  const folderId = id("tc-unit-wise");
  const path = "/explore/f/" + folderId + "/y";
  const folder = await fetch(origin + "/seo/folder/" + folderId + "/y");
  assert.equal(folder.status, 200);
  const page = await folder.text();
  assert.match(page, /<h1>AKTU BAS401 Technical Communication Unit-wise Notes<\/h1>/);
  assert.ok(page.includes('rel="canonical" href="' + site + path + '"'));
  assert.match(page, /Protected files require approved StudyKarle access/);
  assert.match(page, /Unit 1 - Fundamentals of Communication\.pdf/);
  assert.match(page, /Unit 5 TC\.pdf/);
  const parent = await fetch(origin + "/seo/folder/" + notesId + "/notes").then((response) => response.text());
  assert.ok(parent.includes('href="' + path + '">Technical Communication unit-wise notes</a>'));
  const sitemap = await fetch(origin + "/seo/sitemap.xml").then((response) => response.text());
  assert.ok(sitemap.includes("<loc>" + site + path + "</loc>"));

  // Move the Notes parent outside the Sem 4 index scope without changing
  // the child’s ID or immediate parent. Editorial data must not enfranchise it.
  await db("drive_nodes").where({ drive_id: storageId("tc-notes") }).update({ parent_drive_id: storageId("year-three-notes") });
  try {
    const moved = await fetch(origin + "/seo/folder/" + folderId + "/y");
    assert.equal(moved.status, 200);
    const html = await moved.text();
    assert.match(html, /name="robots" content="noindex, nofollow"/);
    assert.doesNotMatch(html, /AKTU BAS401 Technical Communication Unit-wise Notes/);
    const movedSitemap = await fetch(origin + "/seo/sitemap.xml").then((response) => response.text());
    assert.ok(!movedSitemap.includes("<loc>" + site + path + "</loc>"));
  } finally {
    await db("drive_nodes").where({ drive_id: storageId("tc-notes") }).update({ parent_drive_id: "17sI9GHU7Jqm17T2JRdxVdwLwcxNhoATL" });
  }
});

test("deep public file details reuse the file and immediate-parent metadata reads", async () => {
  const fileId = id("coa-question-bank");
  const folderStorage = "1Kc5mrfKnJMuySP2pLy86taQ2DOv5YdGi";
  const folderId = id(folderStorage);
  const queries = [];
  const countQuery = (query) => {
    if (query.sql.includes('"drive_nodes"')) queries.push(query.bindings || []);
  };
  db.on("query", countQuery);
  try {
    const response = await fetch(origin + "/api/public/library/files/" + fileId);
    assert.equal(response.status, 200);
    const { data } = await response.json();
    assert.equal(data.node.nodeId, fileId);
    assert.equal(data.parent.nodeId, folderId);
    assert.equal(data.ancestors.at(-1).nodeId, folderId);
    assert.equal(queries.filter((bindings) => bindings.includes(storageId("coa-question-bank"))).length, 1);
    assert.equal(queries.filter((bindings) => bindings.includes(folderStorage)).length, 1);
  } finally {
    db.removeListener("query", countQuery);
  }
});

test("only the existing Year 1 hub at root with both reviewed groups is indexable", async () => {
  const path = "/explore/f/" + id("year-one") + "/year-1";
  const route = origin + "/seo/folder/" + id("year-one") + "/year-1";
  const sitemap = () => fetch(origin + "/seo/sitemap.xml").then(r => r.text());
  const page = await fetch(route);
  const html = await page.text();
  assert.equal(page.status, 200);
  assert.equal(page.headers.get("x-robots-tag"), null);
  assert.match(html, /name="robots" content="index, follow, max-image-preview:large"/);
  assert.ok(html.includes('rel="canonical" href="' + site + path + '"'));
  assert.match(html, /<h1>AKTU B.Tech First-Year Notes and Question Papers<\/h1>/);
  assert.match(html, /Match the subjects to your college timetable/);
  assert.match(html, /Protected files require approved StudyKarle access/);
  for (const [key, slug] of [["physics-group", "sem-1-physics-group"], ["chemistry-group", "sem-2-chemistry-group"]]) {
    assert.ok(html.includes('href="/explore/f/' + id(key) + '/' + slug + '"'));
  }
  assert.equal((await sitemap()).split("<loc>" + site + path + "</loc>").length, 2);
  const alias = await fetch(route.replace(/year-1$/, "first-year"), { redirect: "manual" });
  assert.equal(alias.status, 301);
  assert.equal(alias.headers.get("location"), path);

  for (const [key, temporaryParent, originalParent] of [
    ["year-one", storageId("sem3"), "seo-root-fixture"],
    ["chemistry-group", storageId("year-three"), storageId("year-one")],
  ]) {
    await db("drive_nodes").where({ drive_id: storageId(key) }).update({ parent_drive_id: temporaryParent });
    try {
      const rejected = await fetch(route);
      assert.equal(rejected.status, 200);
      assert.equal(rejected.headers.get("x-robots-tag"), "noindex, nofollow");
      assert.doesNotMatch(await rejected.text(), /AKTU B.Tech First-Year Notes and Question Papers/);
      assert.ok(!(await sitemap()).includes("<loc>" + site + path + "</loc>"));
    } finally {
      await db("drive_nodes").where({ drive_id: storageId(key) }).update({ parent_drive_id: originalParent });
    }
  }
});
