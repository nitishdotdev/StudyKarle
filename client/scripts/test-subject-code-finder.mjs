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
  "2019-20": {
    3: "KCS301 KCS302 KCS303 KAS302 KCS351 KCS352 KCS353",
    4: "KAS402 KCS401 KCS402 KCS403 KCS451 KCS452 KCS453",
  },
  "2022-23": {
    1: "BAS101 BAS102 BAS103 BAS104 BAS105 BEE101 BEC101 BCS101 BME101 BAS151 BAS152 BEE151 BEC151 BCS151 BAS155",
    2: "BAS201 BAS202 BAS203 BAS204 BAS205 BEE201 BEC201 BCS201 BME201 BAS251 BAS252 BEE251 BEC251 BCS251 BAS255",
  },
  "2023-24": {
    3: "BCS301 BCS302 BCS303 BAS303 BAS301 BVE301 BCC301 BCC302 BCS351 BCS352 BCS353",
    4: "BAS403 BAS401 BVE401 BCC401 BCC402 BCS401 BCS402 BCS403 BCS451 BCS452 BCS453",
  },
  "2026-27": {
    1: "AAS101E AAS102D AAS103D AEE101A AEC101A ACS101 AAS104 AAS105 AAI101 AME101A AAS151 AAS152D AEE151A AEC151A ACE151E AID151 AAS153 AAC101 AGP151",
    2: "AAS201E AAS202D AAS203D AEE201A AEC201A ACS201 AAS204 AAS205 AAI201 AME201A AAS251 AAS252D AEE251A AEC251A ACE251E AID251 AAS253 AAC201 AGP251",
  },
};

test("All 104 verified records retain their exact scheme, semester, year and source", () => {
  assert.equal(allRows.length, 104);
  assert.equal(new Set(allRows.map(row => row.code)).size, allRows.length);
  assert.equal(new Set(subjectsByCode.map(subject => subject.id)).size, subjectsByCode.length);
  for (const [scheme, slots] of Object.entries(verifiedSlots)) {
    for (const [sem, codes] of Object.entries(slots)) {
      const semester = Number(sem);
      const rows = allRows.filter((row) => row.scheme === scheme && row.semester === semester);
      assert.deepEqual(rows.map(({ code }) => code).sort(), codes.split(" ").sort(), `${scheme}, semester ${sem}`);
      assert.ok(rows.every(({ year }) => year === Math.ceil(semester / 2)));
      assert.ok(rows.every(({ page }) => Number.isInteger(page) && page >= 2));
    }
  }

  const officialCse = subjectCodeSchemes["2026-27"];
  assert.equal(new URL(officialCse.scheme).hostname, "fms.aktu.ac.in");
  const cseContinued = {
    1: "ACE151E AID151 AAS153 AAC101 AGP151",
    2: "ACE251E AID251 AAS253 AAC201 AGP251",
  };
  const htmlByCode = Object.fromEntries([...html.matchAll(/<li data-code ([^>]*)>\s*<strong>([A-Z0-9]+)<\/strong>([\s\S]+?)<\/li>/g)]
    .map(([, attributes, code, content]) => [code, { attributes, content }]));
  assert.equal(Object.keys(htmlByCode).length, allRows.length);
  for (const { code, scheme, semester, page } of allRows) {
    const source = subjectCodeSchemes[scheme];
    const href = (source.scheme + "#page=" + page).replaceAll("&", "&amp;");
    const { attributes, content } = htmlByCode[code];
    assert.ok(attributes.includes(`data-scheme="${scheme}" data-semester="${semester}"`), code);
    assert.ok(content.includes(`Semester ${semester} · ${source.label}`), code);
    assert.ok(content.includes(`href="${href}"`), code);
    assert.equal(page, scheme === "2026-27"
      ? (semester === 1 ? 2 : 5) + Number(cseContinued[semester].split(" ").includes(code))
      : (semester % 2 === 1 ? 2 : 3), code);
  }

  // A similar title or numeric suffix must not turn a newer course into
  // a legacy subject or link it to catalog material for another scheme.
  const subjectFor = (code) => subjectsByCode.find(({ rows }) => rows.some((row) => row.code === code));
  for (const [oldCode, newCode] of [["BAS103", "AAS103D"], ["BAS203", "AAS203D"], ["BAS101", "AAS101E"], ["BAS102", "AAS102D"], ["BCS101", "ACS101"], ["BCS301", "ACS201"]]) {
    assert.notEqual(subjectFor(oldCode).id, subjectFor(newCode).id);
    assert.equal(subjectFor(newCode).path, undefined);
  }
  assert.ok(subjectsByCode.filter(({ rows }) => rows.some(({ scheme }) => scheme === "2026-27"))
    .every(({ path, rows }) => !path && rows.every(({ scheme }) => scheme === "2026-27")));
  assert.equal(subjectFor("ASS251"), undefined);
});

test("lab records are not aliases or unverified study-material links", () => {
  const find = code => subjectsByCode.find(({ rows }) => rows.some(row => row.code === code));
  for (const [theory, practical] of [
    ["BAS101", "BAS151"], ["BAS202", "BAS252"], ["BCS101", "BCS151"], ["BCS201", "BCS251"],
    ["BCS301", "BCS351"], ["BCS302", "BCS352"], ["BCS401", "BCS451"], ["BCS403", "BCS452"],
    ["KCS301", "KCS351"], ["KCS302", "KCS352"], ["KCS303", "KCS353"], ["KCS403", "KCS452"],
    ["AAS201E", "AAS251"], ["AAS102D", "AAS152D"], ["AEE201A", "AEE251A"], ["AEC101A", "AEC151A"],
  ]) {
    assert.notEqual(find(theory).id, find(practical).id);
    assert.match(find(practical).name, /Lab$/);
    assert.equal(find(practical).path, undefined);
  }
  assert.equal(find("BCS403").name, "Object Oriented Programming with Java");
  assert.equal(find("KCS403").name, "Microprocessor");
  assert.equal(find("BCS353").name, "Web Designing Workshop");
  assert.equal(find("KCS353").name, "Discrete Structure and Logic Lab");
  assert.equal(find("BCS453").name, "Cyber Security Workshop");
  assert.equal(find("KCS453").name, "Python Language Programming Lab");
  assert.notEqual(find("ACE251E").id, find("AID251").id);
  assert.equal(find("AAS253").name, "Language Lab");
  assert.equal(find("AAC201").name, "Environment & Sustainability");
  assert.equal(find("AGP251").name, "General Proficiency");
});

test("the canonical page works without JS, preserves local-only behavior and stays lightweight", async () => {
  assert.equal((html.match(/<h1\b/g) || []).length, 1);
  assert.equal((html.match(/rel="canonical"/g) || []).length, 1);
  assert.ok(html.includes(`rel="canonical" href="${site}${subjectCodeFinderPath}"`));
  assert.match(html, /name="robots" content="index, follow/);
  assert.equal((html.match(/<li data-code /g) || []).length, allRows.length);
  assert.match(html, /id="finder-filter" hidden/);
  assert.match(html, /<label for="finder-scheme">Academic scheme<\/label>/);
  assert.match(html, /<h2 id="year-1">Year 1<\/h2>[\s\S]+<h2 id="year-2">Year 2<\/h2>/);
  assert.match(html, /<noscript>.*href="#year-1".*href="#year-2".*<\/noscript>/);
  assert.match(html, /BCS302 is Computer Organization and Architecture\. BCS352 is its lab/);
  const catalog = await read("dist/explore/index.html");
  assert.ok(catalog.includes(`href="${subjectCodeFinderPath}">Find your AKTU theory or lab code</a>`));
  const guide = await read("dist/how-it-works/index.html");
  assert.ok(guide.includes(`href="${subjectCodeFinderPath}">Check your AKTU subject code</a>`));
  assert.deepEqual([...html.matchAll(/<script\s+src="([^"]+)"/g)].map((m) => m[1]), ["/subject-code-finder.js"]);
  assert.doesNotMatch(html, /<form\b|<iframe\b|<(?:input|select)[^>]+name=|\/assets\/|drive\.google\.com|\/api\/|googletagmanager/i);
  assert.doesNotMatch(toolScript, /fetch\s*\(|XMLHttpRequest|localStorage|sessionStorage|sendBeacon|innerHTML/);
  for (const path of [...Object.values(yearCollectionPaths), ...subjectsByCode.map((subject) => subject.path).filter(Boolean)]) {
    assert.ok(html.includes(`href="${path}"`), path);
  }
  assert.notEqual(yearCollectionPaths[1], yearCollectionPaths[2]);
  for (const subject of subjectsByCode.filter(({ path }) => path)) {
    const url = new URL(subject.path, site);
    assert.equal(url.pathname, "/explore/search");
    assert.equal(url.searchParams.get("q"), subject.name);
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
      dataset: { scheme, semester },
      querySelector: () => ({ textContent: code }),
    }));
    return {
      hidden: false, items, dataset: { subject: aliases },
      querySelector: () => ({ textContent: name }),
      querySelectorAll: () => items,
    };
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
  assert.equal(status.textContent, "104 matching codes.");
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
      codes: years.flatMap(({ groups }) => groups.flatMap(({ items }) => items.filter(({ hidden }) => !hidden)
        .map((item) => item.querySelector("strong").textContent.toLowerCase()))),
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
  assert.deepEqual(filter("physics", "2022-23").codes, ["bas101", "bas201", "bas151", "bas251"]);
  assert.deepEqual(filter("physics", "2026-27").codes, ["aas101e", "aas201e", "aas151", "aas251"]);
  assert.deepEqual(filter("data structure", "2026-27").codes, ["acs201"]);
  assert.deepEqual(filter("data structure", "2023-24").codes, ["bcs301", "bcs351"]);
  assert.deepEqual(filter("DS lab", "2023-24").codes, ["bcs351"]);
  assert.deepEqual(filter("COA practical").codes, ["bcs352"]);
  assert.deepEqual(filter("PPS lab").codes, ["bcs151", "bcs251"]);
  assert.deepEqual(filter("Java lab").codes, ["bcs452"]);
  assert.deepEqual(filter("KCS-403", "2023-24").codes, []);
  assert.deepEqual(filter("KCS-403", "2019-20").codes, ["kcs403"]);
  assert.deepEqual(filter("tafl").codes, ["bcs402", "kcs402"]);
  assert.deepEqual(filter("2026–27").codes.sort(), Object.values(verifiedSlots["2026-27"]).join(" ").toLowerCase().split(" ").sort());
  assert.deepEqual(filter("semester 2", "2026-27").codes.sort(), verifiedSlots["2026-27"][2].toLowerCase().split(" ").sort());
  assert.deepEqual(filter("AEE 151A").codes, ["aee151a"]);
  assert.deepEqual(filter("AEE 151").codes, []);
  assert.deepEqual(filter("AAS251", "2026-27").codes, ["aas251"]);
  assert.deepEqual(filter("ASS251").codes, []);
  assert.deepEqual(filter("drawing lab", "2026-27").codes, ["ace151e", "ace251e"]);
  assert.deepEqual(filter("prompt engineering", "2026-27").codes, ["aai101", "aai201"]);
  assert.deepEqual(filter("non-credit", "2026-27").codes, ["aas153", "aas253", "aac101", "aac201", "agp151", "agp251"]);
  assert.deepEqual(filter("maths 4").codes, ["bas303", "bas403", "kas302", "kas402"]);
  assert.deepEqual(filter("DSTL").codes, ["bcs303", "kcs303", "kcs353"]);
  assert.match(filter("XYZ000").status, /^No matching codes in this guide/);
  assert.equal(filter("").codes.length, 104);
});
