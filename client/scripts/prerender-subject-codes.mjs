import { mkdir, writeFile } from "node:fs/promises";
import { subjectCodeFinderPath, subjectCodeSchemes, subjectsByCode, yearCollectionPaths } from "../src/content/aktu-subject-codes.mjs";

const dir = new URL(`../dist${subjectCodeFinderPath}/`, import.meta.url);
const title = "AKTU Subject Code Finder: B.Tech Years 1 and 2 | StudyKarle";
const description = "Look up selected AKTU Year 1 and Year 2 subject codes. Compare semesters and academic schemes, check official syllabus tables, and find related StudyKarle notes.";
const canonical = "https://www.studykarle.me" + subjectCodeFinderPath;
const escape = (value) => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

function subjectSection({ id, name, aliases, path, rows }) {
  const list = rows.map(({ code, scheme, semester, page }) => {
    const source = subjectCodeSchemes[scheme];
    const scope = source.scope.replace(/^Year [12] /, "");
    return `        <li data-code data-scheme="${scheme}" data-semester="${semester}">
          <strong>${escape(code)}</strong>
          <span>Semester ${semester} · ${source.label} ${escape(scope)}</span>
          <a rel="noreferrer" href="${escape(source.scheme + "#page=" + page)}">${source.label} AKTU scheme, p. ${page} (PDF)</a>
        </li>`;
  }).join("\n");

  const resourceLink = path ? `\n      <p><a href="${escape(path)}">Browse ${escape(name)} resources</a></p>` : "";
  return `    <section data-subject="${escape(aliases)}">
      <h3 id="${id}">${escape(name)}</h3>${resourceLink}
      <ul>
${list}
      </ul>
    </section>`;
}

const years = Object.entries(yearCollectionPaths).map(([year, path]) => `  <div data-year>
    <h2 id="year-${year}">Year ${year}</h2>
    <p><a href="${escape(path)}">Browse the existing Year ${year} collection</a>. Check the code and scheme before using any notes or papers.</p>
${subjectsByCode.filter((item) => item.year === Number(year)).map(subjectSection).join("\n")}
  </div>`).join("\n");

const sources = Object.values(subjectCodeSchemes).map(({ label, scope, audience, scheme }) =>
  `      <li><a rel="noreferrer" href="${escape(scheme + "#page=1")}">${label} AKTU ${escape(scope)} scheme (PDF)</a>: ${escape(audience)}.</li>`).join("\n");
const options = Object.entries(subjectCodeSchemes).map(([scheme, { label, scope }]) =>
  `          <option value="${scheme}">${label} · ${escape(scope)}</option>`).join("\n");

const document = `<!doctype html>
<html lang="en-IN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title>
  <meta name="description" content="${description}">
  <meta name="robots" content="index, follow, max-image-preview:large">
  <link rel="canonical" href="${canonical}">
  <meta property="og:type" content="website">
  <meta property="og:title" content="${title}">
  <meta property="og:description" content="${description}">
  <meta property="og:url" content="${canonical}">
  <link rel="icon" href="/studykarle-logo.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/subject-code-finder.css">
  <script src="/subject-code-finder.js" defer></script>
</head>
<body>
  <header>
    <nav aria-label="Primary"><a href="/">StudyKarle</a> <a href="/explore">Browse Study Materials</a></nav>
  </header>
  <main>
    <h1>AKTU Subject Code Finder</h1>
    <p>Match a code to its subject, semester and syllabus scheme. This guide covers selected B.Tech Year 1 and Year 2 courses, not all AKTU programs or batches.</p>
    <p>Start with the code on your exam registration. A shared subject name does not mean the older and newer papers follow the same syllabus.</p>
    <p><strong>Theory or lab?</strong> In the 2023–24 CSE scheme, BCS302 is Computer Organization and Architecture. BCS352 is its lab. For Data Structure, compare BCS301 with BCS351. Search for the full code or add “lab” to the subject name.</p>

    <div id="finder-filter" hidden>
      <div class="finder-fields">
        <div>
          <label for="subject-query">Filter by code or subject</label>
          <input id="subject-query" type="search" placeholder="e.g. BAS103, BCS302 or physics" autocomplete="off" maxlength="64">
        </div>
        <div>
          <label for="finder-scheme">Academic scheme</label>
          <select id="finder-scheme">
            <option value="">All listed schemes</option>
${options}
          </select>
        </div>
      </div>
      <p id="finder-status" role="status" aria-atomic="true"></p>
    </div>
    <noscript><nav aria-label="Jump to year"><a href="#year-1">Year 1</a> · <a href="#year-2">Year 2</a></nav></noscript>
    <div id="finder-results">
${years}
    </div>

    <h2>Are BCS403 and KCS403 the same subject?</h2>
    <p>No. In Semester 4, BCS403 covers object oriented programming with Java under the 2023–24 scheme. KCS403 is Microprocessor under the 2019–20 scheme. The prefix matters even when the digits match.</p>

    <h2>Why can a subject have two semester codes?</h2>
    <p>The 2022–23 Year 1 common scheme lists alternative courses in some slots, including Engineering Physics or Engineering Chemistry. Mathematics I is BAS103 in Semester 1 and Mathematics II is BAS203 in Semester 2. Match the other courses to your allocated group rather than assuming every option is compulsory.</p>
    <p>The 2026–27 first-year CSE stream lists A-series codes with stream-specific titles. AAS103D is Calculus and Linear Algebra, not the older BAS103 syllabus. ACS201 is a first-year course, not the second-year BCS301 course.</p>
    <p>In the 2026–27 CSE tables, AAS251 is the Semester 2 Applied Physics Lab. Language Lab and Environment &amp; Sustainability are non-credit alternatives, not two names for the same course. General Proficiency is separately listed as non-credit. Check your timetable and registration for your group.</p>
    <p>The 2023–24 Year 2 course table pairs Technical Communication with Universal Human Values, and Cyber Security with Python Programming. Check which semester your college assigns to each course.</p>

    <h2>Which Mathematics IV semester applies to me?</h2>
    <p>In these Year 2 schemes, Mathematics IV and the open elective occupy alternate semester slots. Use BAS303 for Semester 3 or BAS403 for Semester 4 under the 2023–24 scheme, according to your allotted slot. KAS302 and KAS402 are the respective older codes. Do not infer your code from where StudyKarle groups the notes.</p>
    <p>Mathematics IV covers partial differential equations, probability and statistics for the branches listed in the <a rel="noreferrer" href="${escape(subjectCodeSchemes["2023-24"].maths)}">2023–24 subject outline (PDF)</a> and <a rel="noreferrer" href="${escape(subjectCodeSchemes["2019-20"].maths)}">older subject outline (PDF)</a>.</p>

    <h2>Which schemes are covered?</h2>
    <ul>
${sources}
    </ul>
    <p>These dates identify when the schemes took effect, not the year an exam was held. For honors, other branches or later revisions, check the <a rel="noreferrer" href="https://aktu.ac.in/syllabus.html">official AKTU syllabus index</a> and your college's course allocation.</p>
  </main>
  <footer>StudyKarle is independent of AKTU. <a href="/privacy">Privacy</a></footer>
</body>
</html>
`;

await mkdir(dir, { recursive: true });
await writeFile(new URL("index.html", dir), document);
