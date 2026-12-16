import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { schemePages, subjectCodeFinderPath, subjectCodeSchemes, subjectsByCode } from "../src/content/aktu-subject-codes.mjs";

const site = "https://www.studykarle.me";
const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");
const toolScript = await read("dist/subject-code-finder.js");
const html = await read(`dist${subjectCodeFinderPath}/index.html`);

test("ten exact syllabus codes keep their source, scheme and semester", () => {
  const rows = subjectsByCode.flatMap(({ rows }) => rows);
  const slots = Object.fromEntries(rows.map(({ code, scheme, semester }) => [code, [scheme, semester]]));
  assert.equal(rows.length, 10);
  assert.deepEqual(slots, {
    BCS301: ["2023-24", 3], KCS301: ["2019-20", 3],
    BCS302: ["2023-24", 3], KCS302: ["2019-20", 3],
    BCS303: ["2023-24", 3], KCS303: ["2019-20", 3],
    BAS303: ["2023-24", 3], BAS403: ["2023-24", 4],
    KAS302: ["2019-20", 3], KAS402: ["2019-20", 4],
  });
  for (const { code, scheme, semester } of rows) {
    assert.ok(html.includes(`<strong>${code}</strong>\n        <span>Semester ${semester} · ${subjectCodeSchemes[scheme].label}</span>`), code);
    const href = (subjectCodeSchemes[scheme].scheme + "#page=" + schemePages[semester]).replaceAll("&", "&amp;");
    assert.ok(html.includes(`href="${href}"`), code);
  }
});

test("the crawlable page works without JS and does not boot the application or tracking", async () => {
  assert.equal((html.match(/<h1\b/g) || []).length, 1);
  assert.equal((html.match(/rel="canonical"/g) || []).length, 1);
  assert.ok(html.includes(`rel="canonical" href="${site}${subjectCodeFinderPath}"`));
  assert.match(html, /name="robots" content="index, follow/);
  assert.equal((html.match(/<li data-code=/g) || []).length, 10);
  assert.match(html, /id="finder-filter" hidden/);
  const guide = await read("dist/how-it-works/index.html");
  assert.ok(guide.includes(`href="${subjectCodeFinderPath}">Check your AKTU subject code</a>`));
  assert.deepEqual([...html.matchAll(/<script\s+src="([^"]+)"/g)].map((m) => m[1]), ["/subject-code-finder.js"]);
  assert.doesNotMatch(html, /<form\b|<iframe\b|<input[^>]+name=|\/assets\/|drive\.google\.com|\/api\/|googletagmanager/i);
  assert.doesNotMatch(toolScript, /fetch\s*\(|XMLHttpRequest|localStorage|sessionStorage|sendBeacon|innerHTML/);
  for (const { path } of subjectsByCode) assert.ok(html.includes(`href="${path}"`), path);
  const rewrite = JSON.parse(await read("vercel.json")).rewrites.find(({ source }) => source === subjectCodeFinderPath);
  assert.deepEqual(rewrite, { source: subjectCodeFinderPath, destination: subjectCodeFinderPath + "/index.html" });
});

function testUI() {
  const groups = subjectsByCode.map(({ name, aliases, rows }) => {
    const items = rows.map(({ code, scheme, semester }) => ({
      hidden: false, dataset: { code: code.toLowerCase(), terms: `${name} ${aliases} ${scheme} semester ${semester}`.toLowerCase() },
    }));
    return { hidden: false, items, querySelectorAll: () => items };
  });
  let onInput;
  const status = {};
  const controls = { hidden: true };
  const input = {
    value: "",
    addEventListener(type, callback) {
      assert.equal(type, "input");
      onInput = callback;
    },
  };
  const elements = { "finder-filter": controls, "finder-status": status, "subject-query": input };
  runInNewContext(toolScript, { document: { getElementById: (id) => elements[id], querySelectorAll: () => groups } });
  assert.equal(controls.hidden, false);
  assert.equal(status.textContent, "10 matching codes.");
  return (value) => {
    input.value = value;
    onInput();
    for (const group of groups) assert.equal(group.hidden, group.items.every(({ hidden }) => hidden));
    return { codes: groups.flatMap(({ items }) => items.filter(({ hidden }) => !hidden).map(({ dataset }) => dataset.code)), status: status.textContent };
  };
}

test("codes are case-insensitive and tolerate a space or hyphen, but never guess a suffix", () => {
  const filter = testUI();
  assert.deepEqual(filter(" BCS-302 ").codes, ["bcs302"]);
  assert.deepEqual(filter("bas 403").codes, ["bas403"]);
  assert.deepEqual(filter("KAS402").codes, ["kas402"]);
  assert.deepEqual(filter("BAS303H").codes, []);
});

test("aliases, unknown codes and clearing the filter remain usable", () => {
  const filter = testUI();
  assert.deepEqual(filter("maths 4").codes, ["bas303", "bas403", "kas302", "kas402"]);
  assert.deepEqual(filter("DSTL").codes, ["bcs303", "kcs303"]);
  assert.match(filter("XYZ000 <script>").status, /^No matching codes in this guide/);
  assert.equal(filter("").codes.length, 10);
});
