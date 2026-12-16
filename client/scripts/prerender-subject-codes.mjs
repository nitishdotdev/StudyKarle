import { mkdir, writeFile } from "node:fs/promises";
import { schemePages, subjectCodeFinderPath, subjectCodeSchemes, subjectsByCode } from "../src/content/aktu-subject-codes.mjs";

const dir = new URL(`../dist${subjectCodeFinderPath}/`, import.meta.url);
const title = "AKTU Subject Code Finder: B.Tech Year 2 | StudyKarle";
const description = "Look up ten AKTU Year 2 subject codes for Data Structures, COA, DSTL and Mathematics IV. Compare the 2023–24 and 2019–20 schemes before choosing notes.";
const canonical = "https://www.studykarle.me" + subjectCodeFinderPath;
const escape = (value) => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

function subjectSection({ id, name, aliases, path, rows }) {
  const list = rows.map(({ code, scheme, semester }) => {
    const source = subjectCodeSchemes[scheme];
    const page = schemePages[semester];
    const keywords = `${name} ${aliases} ${scheme} semester ${semester}`.toLowerCase();
    return `      <li data-code="${escape(code.toLowerCase())}" data-terms="${escape(keywords)}">
        <strong>${escape(code)}</strong>
        <span>Semester ${semester} · ${source.label}</span>
        <a rel="noreferrer" href="${escape(source.scheme + "#page=" + page)}" aria-label="AKTU ${source.label} scheme for ${escape(name)}, page ${page} (PDF)">AKTU scheme, p. ${page}</a>
      </li>`;
  }).join("\n");

  return `    <section data-subject aria-labelledby="${id}">
      <h2 id="${id}">${escape(name)}</h2>
      <p><a href="${path}">Browse ${escape(name)} resources</a></p>
      <ul>
${list}
      </ul>
    </section>`;
}

const sources = Object.values(subjectCodeSchemes).map(({ label, audience, scheme }) =>
  `      <li><a rel="noreferrer" href="${escape(scheme + "#page=1")}">${label} AKTU scheme (PDF)</a>: ${escape(audience)}.</li>`).join("\n");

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
    <p>Match a code to its subject, semester and syllabus scheme. This guide covers selected B.Tech Year 2 courses, not all AKTU programs or batches.</p>
    <p>Start with the code on your exam registration. A shared subject name does not mean the older and newer papers follow the same syllabus.</p>

    <div id="finder-filter" hidden>
      <label for="subject-query">Filter by code or subject</label>
      <input id="subject-query" type="search" placeholder="e.g. BCS302 or Maths IV" autocomplete="off" maxlength="64">
      <p id="finder-status" role="status" aria-atomic="true"></p>
    </div>
    <div id="finder-results">
${subjectsByCode.map(subjectSection).join("\n")}
    </div>

    <h2>Which Mathematics IV semester applies to me?</h2>
    <p>In these schemes, Mathematics IV and the open elective occupy alternate semester slots. Use BAS303 for Semester 3 or BAS403 for Semester 4 under the 2023–24 scheme, according to your allotted slot. KAS302 and KAS402 are the respective older codes. Do not infer your code from where StudyKarle groups the notes.</p>
    <p>Mathematics IV covers partial differential equations, probability and statistics for the branches listed in the <a rel="noreferrer" href="${escape(subjectCodeSchemes["2023-24"].maths)}">2023–24 subject outline (PDF)</a> and <a rel="noreferrer" href="${escape(subjectCodeSchemes["2019-20"].maths)}">older subject outline (PDF)</a>.</p>

    <h2>Which schemes are covered?</h2>
    <ul>
${sources}
    </ul>
    <p>These dates identify when the schemes took effect, not the year an exam was held. For honors, other branches or newer intake schemes, check the <a rel="noreferrer" href="https://aktu.ac.in/syllabus.html">official AKTU syllabus index</a> and your college's course allocation.</p>
  </main>
  <footer>StudyKarle is independent of AKTU. <a href="/privacy">Privacy</a></footer>
</body>
</html>
`;

await mkdir(dir, { recursive: true });
await writeFile(new URL("index.html", dir), document);
