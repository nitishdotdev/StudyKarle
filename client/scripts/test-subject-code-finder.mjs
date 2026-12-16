import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { gzipSync } from "node:zlib";
import { subjectCodeFinderPath, subjectCodeSchemes, subjectsByCode, yearCollectionPaths } from "../src/content/aktu-subject-codes.mjs";

const site = "https://www.studykarle.me";
const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");
const toolScript = await read("dist/subject-code-finder.js");
const style = await read("dist/subject-code-finder.css");
const html = await read(`dist${subjectCodeFinderPath}/index.html`);
const allRows = subjectsByCode.flatMap(({ year, rows }) => rows.map((row) => ({ year, ...row })));

const verifiedSlots = {
  "2019-20": { 3: "KCS301 KCS302 KCS303 KAS302", 4: "KAS402" },
  "2022-23": {
    1: "BAS101 BAS102 BAS103 BAS104 BAS105 BEE101 BEC101 BCS101 BME101",
    2: "BAS201 BAS202 BAS203 BAS204 BAS205 BEE201 BEC201 BCS201 BME201",
  },
  "2023-24": {
    3: "BCS301 BCS302 BCS303 BAS303 BAS301 BVE301 BCC301 BCC302 BCS353",
    4: "BAS403 BAS401 BVE401 BCC401 BCC402",
  },
  "2026-27": {
    1: "AAS103D AAS101E AAS102D ACS101",
    2: "AAS203D AAS201E AAS202D ACS201",
  },
};

test("All 45 verified records retain their exact scheme, semester, year and source", () => {
  assert.equal(allRows.length, 45);
  for (const [scheme, slots] of Object.entries(verifiedSlots)) {
    for (const [sem, codes] of Object.entries(slots)) {
      const semester = Number(sem);
      const rows = allRows.filter((row) => row.scheme === scheme && row.semester === semester);
      assert.deepEqual(rows.map(({ code }) => code).sort(), codes.split(" ").sort(), `${scheme}, semester ${sem}`);
      assert.ok(rows.every(({ year }) => year === Math.ceil(semester / 2)));
      assert.ok(rows.every(({ page }) => Number.isInteger(page) && page >= 2));
    }
  }

  const cited2026Pages = { AAS103D: 3, AAS203D: 9, AAS101E: 3, AAS201E: 9, AAS102D: 4, AAS202D: 9, ACS101: 2, ACS201: 7 };
  for (const { code, scheme, semester, page } of allRows) {
    const source = subjectCodeSchemes[scheme];
    const href = (source.scheme + "#page=" + page).replaceAll("&", "&amp;");
    const record = html.match(new RegExp(`<li data-code="${code.toLowerCase()}"[^>]*>([\\s\\S]+?)</li>`))?.[1];
    assert.ok(record?.includes(`<strong>${code}</strong>`), code);
    assert.ok(record.includes(`Semester ${semester} · ${source.label}`), code);
    assert.ok(record.includes(`href="${href}"`), code);
    assert.equal(page, scheme === "2026-27" ? cited2026Pages[code] : (semester % 2 === 1 ? 2 : 3), code);
  }

  // A similar title or numeric suffix must not turn a newer course into
  // a legacy subject or link it to catalog material for another scheme.
  const subjectFor = (code) => subjectsByCode.find(({ rows }) => rows.some((row) => row.code === code));
  for (const [oldCode, newCode] of [["BAS103", "AAS103D"], ["BAS203", "AAS203D"], ["BAS101", "AAS101E"], ["BAS102", "AAS102D"], ["BCS101", "ACS101"], ["BCS301", "ACS201"]]) {
    assert.notEqual(subjectFor(oldCode).id, subjectFor(newCode).id);
    assert.equal(subjectFor(newCode).path, undefined);
  }
});

test("the canonical page works without JS, preserves local-only behavior and stays lightweight", async () => {
  assert.equal((html.match(/<h1\b/g) || []).length, 1);
  assert.equal((html.match(/rel="canonical"/g) || []).length, 1);
  assert.ok(html.includes(`rel="canonical" href="${site}${subjectCodeFinderPath}"`));
  assert.match(html, /name="robots" content="index, follow/);
  assert.equal((html.match(/<li data-code=/g) || []).length, allRows.length);
  assert.match(html, /id="finder-filter" hidden/);
  assert.match(html, /<label for="finder-scheme">Academic scheme<\/label>/);
  assert.match(html, /<h2>Year 1<\/h2>[\s\S]+<h2>Year 2<\/h2>/);
  const guide = await read("dist/how-it-works/index.html");
  assert.ok(guide.includes(`href="${subjectCodeFinderPath}">Check your AKTU subject code</a>`));
  assert.deepEqual([...html.matchAll(/<script\s+src="([^"]+)"/g)].map((m) => m[1]), ["/subject-code-finder.js"]);
  assert.doesNotMatch(html, /<form\b|<iframe\b|<(?:input|select)[^>]+name=|\/assets\/|drive\.google\.com|\/api\/|googletagmanager/i);
  assert.doesNotMatch(toolScript, /fetch\s*\(|XMLHttpRequest|localStorage|sessionStorage|sendBeacon|innerHTML/);
  for (const path of [...Object.values(yearCollectionPaths), ...subjectsByCode.map((subject) => subject.path).filter(Boolean)]) {
    assert.ok(html.includes(`href="${path}"`), path);
  }
  const rewrite = JSON.parse(await read("vercel.json")).rewrites.find(({ source }) => source === subjectCodeFinderPath);
  assert.deepEqual(rewrite, { source: subjectCodeFinderPath, destination: subjectCodeFinderPath + "/index.html" });

  const compressed = [html, style, toolScript].reduce((n, asset) => n + gzipSync(asset).length, 0);
  assert.ok(compressed <= 8192, `HTML, CSS and filter JS total ${compressed} gzip bytes, over the 8 KiB budget`);
});

function testUI() {
  const makeGroup = ({ name, aliases, rows }) => {
    const items = rows.map(({ code, scheme, semester }) => ({
      hidden: false,
      dataset: { code: code.toLowerCase(), scheme, terms: `${name} ${aliases} ${scheme} semester ${semester}`.toLowerCase() },
    }));
    return { hidden: false, items, querySelectorAll: () => items };
  };
  const years = [1, 2].map((year) => {
    const groups = subjectsByCode.filter((item) => item.year === year).map(makeGroup);
    return { hidden: false, groups, querySelectorAll: () => groups };
  });
  const listeners = {};
  const status = {};
  const controls = { hidden: true };
  const input = { value: "", addEventListener: (type, fn) => { listeners[type] = fn; } };
  const scheme = { value: "", addEventListener: (type, fn) => { listeners[type] = fn; } };
  const elements = { "finder-filter": controls, "finder-status": status, "subject-query": input, "finder-scheme": scheme };
  runInNewContext(toolScript, { document: { getElementById: (id) => elements[id], querySelectorAll: () => years } });
  assert.equal(controls.hidden, false);
  assert.equal(status.textContent, "45 matching codes.");
  return (value, schemeValue = "") => {
    input.value = value;
    if (schemeValue !== scheme.value) {
      scheme.value = schemeValue;
      listeners.change();
    }
    listeners.input();
    for (const year of years) {
      for (const group of year.groups) assert.equal(group.hidden, group.items.every(({ hidden }) => hidden));
      assert.equal(year.hidden, year.groups.every(({ hidden }) => hidden));
    }
    return {
      codes: years.flatMap(({ groups }) => groups.flatMap(({ items }) => items.filter(({ hidden }) => !hidden).map(({ dataset }) => dataset.code))),
      status: status.textContent,
    };
  };
}

test("exact codes keep suffixes and both the text and scheme filters work", () => {
  const filter = testUI();
  assert.deepEqual(filter(" BCS-302 ").codes, ["bcs302"]);
  assert.deepEqual(filter("bas 403").codes, ["bas403"]);
  assert.deepEqual(filter("KAS402").codes, ["kas402"]);
  assert.deepEqual(filter("BAS303H").codes, []);
  assert.deepEqual(filter("aas 103d").codes, ["aas103d"]);
  assert.deepEqual(filter("aas103", "2026-27").codes, []);
  assert.deepEqual(filter("physics", "2022-23").codes, ["bas101", "bas201"]);
  assert.deepEqual(filter("physics", "2026-27").codes, ["aas101e", "aas201e"]);
  assert.deepEqual(filter("data structure", "2026-27").codes, ["acs201"]);
  assert.deepEqual(filter("data structure", "2023-24").codes, ["bcs301"]);
  assert.deepEqual(filter("2026–27").codes, ["aas103d", "aas203d", "aas101e", "aas201e", "aas102d", "aas202d", "acs101", "acs201"]);
  assert.deepEqual(filter("semester 2", "2026-27").codes, ["aas203d", "aas201e", "aas202d", "acs201"]);
  assert.deepEqual(filter("maths 4").codes, ["bas303", "bas403", "kas302", "kas402"]);
  assert.deepEqual(filter("DSTL").codes, ["bcs303", "kcs303"]);
  assert.match(filter("XYZ000").status, /^No matching codes in this guide/);
  assert.equal(filter("").codes.length, 45);
});
