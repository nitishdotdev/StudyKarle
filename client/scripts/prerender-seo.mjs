import { buildHomepage } from "./render-homepage.mjs";
import { checkPublicCatalog } from "../src/utils/catalogBootstrap.mjs";
import { accessGuide } from "../src/content/access-guide.mjs";
import { academicDiscoveryLinks } from "../src/content/academic-collections.mjs";
import { mkdir, readFile, writeFile } from "node:fs/promises";

const root = new URL("../dist/", import.meta.url);
const base = await readFile(new URL("index.html", root), "utf8");
const site = "https://www.studykarle.me";
const image = `${site}/social-preview.png`;

const pages = {
  "/": {
    title: "StudyKarle | Engineering Notes, PYQs and Study Materials",
    description:
      "StudyKarle organizes engineering notes, previous-year papers, assignments, lab files and semester-wise study materials. Browse all four academic years and request access when opening a protected file.",
    heading: "Engineering Notes, PYQs and Study Materials",
    intro:
      "StudyKarle brings notes, previous-year papers, assignments, lab files and semester-wise resources into one structured academic platform.",
  },
  "/explore": {
    // Must match GUEST_SEO_ROOT and the "Browse Resources" heading in pages/DashboardPage.jsx,
    // which the React app writes after it loads. validate-seo.mjs enforces this.
    title: "Browse Engineering Notes and PYQs by Year | StudyKarle",
    description: "Browse engineering notes, previous-year question papers, assignments and lab materials by year and subject on StudyKarle.",
    heading: "Browse Resources",
    intro: "Explore semester-wise academic folders and resource information on StudyKarle.",
  },
  "/features": {
    title: "StudyKarle Features | Organized Academic Resources",
    description:
      "Explore StudyKarle features for finding semester-wise notes, previous-year papers, assignments and engineering study resources through an account-based access process.",
    heading: "Everything students need in one disciplined layout.",
    intro:
      "StudyKarle makes academic resources easier to discover with semester-wise organization, searchable materials and focused study workflows.",
  },
  "/how-it-works": {
    title: "How StudyKarle Works | Find Study Materials Faster",
    description:
      "Learn how to browse academic resources across four years, request access to a protected file and start studying after approval.",
    ...accessGuide,
  },
  "/about": {
    title: "About StudyKarle | Student-Focused Academic Resources",
    description:
      "StudyKarle is a student-focused platform for discovering organized notes, papers, assignments and other engineering study materials through approved semester access.",
    heading: "Built to make learning accessible for every student.",
    intro:
      "StudyKarle is a student-focused academic resource platform designed to make useful study material easier to find and use through approved semester access.",
  },
  "/contact": {
    title: "Contact StudyKarle | Academic Resource Support",
    description:
      "Contact StudyKarle with questions, feedback or issues about the academic resource platform and its study materials.",
    heading: "Questions, feedback, or an issue to report?",
    intro:
      "Contact StudyKarle for support, feedback, or questions about the academic resource platform.",
  },
  "/privacy": {
    title: "StudyKarle Privacy Policy",
    description:
      "Read the StudyKarle privacy policy covering account information, secure sessions, data use and user rights.",
    heading: "Privacy Policy",
    intro:
      "This policy explains what information StudyKarle collects, how it is used, and the choices available to users.",
  },
  "/terms": {
    title: "StudyKarle Terms of Service",
    description:
      "Read the StudyKarle terms covering academic resource use, accounts, content accuracy and prohibited conduct.",
    heading: "Terms of Service",
    intro:
      "These terms explain acceptable use of StudyKarle, account responsibilities, and the limits of academic resource content.",
  },
};

function escapeHtml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function removeSchemaScript(html) {
  const start = html.indexOf('<script id="studykarle-schema"');
  if (start === -1) return html;
  const endMarker = "</script>";
  const end = html.indexOf(endMarker, start);
  if (end === -1) return html;
  return html.slice(0, start) + html.slice(end + endMarker.length);
}

const homepage = await buildHomepage();

function renderPage(path, page) {
  const canonical = `${site}${path === "/" ? "/" : path}`;
  const schema = JSON.stringify({
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${site}/#organization`,
        name: "StudyKarle",
        url: `${site}/`,
        logo: `${site}/studykarle-logo.svg`,
      },
      {
        "@type": "WebSite",
        "@id": `${site}/#website`,
        url: `${site}/`,
        name: "StudyKarle",
        publisher: { "@id": `${site}/#organization` },
      },
      {
        "@type": "WebPage",
        "@id": `${canonical}#webpage`,
        url: canonical,
        name: page.title,
        description: page.description,
        isPartOf: { "@id": `${site}/#website` },
      },
    ],
  });
  const head = `
    <title>${escapeHtml(page.title)}</title>
    <meta name="description" content="${escapeHtml(page.description)}" />
    <meta name="robots" content="${page.noindex ? "noindex, nofollow" : "index, follow, max-image-preview:large"}" />
    ${page.noindex ? "" : `<link rel="canonical" href="${canonical}" />`}
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${escapeHtml(page.title)}" />
    <meta property="og:description" content="${escapeHtml(page.description)}" />
    ${page.noindex ? "" : `<meta property="og:url" content="${canonical}" />`}
    <meta property="og:image" content="${image}" />
    <meta property="og:image:secure_url" content="${image}" />
    <meta property="og:image:type" content="image/png" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:site_name" content="StudyKarle" />
    <meta property="og:locale" content="en_IN" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtml(page.title)}" />
    <meta name="twitter:description" content="${escapeHtml(page.description)}" />
    <meta name="twitter:image" content="${image}" />
    <meta name="twitter:image:alt" content="StudyKarle academic resources" />
    ${page.noindex ? "" : `<script id="studykarle-schema" type="application/ld+json">${schema}</script>`}`;
  const browseLink = '<p><a class="text-primary underline" href="/explore">Browse the StudyKarle resource library</a></p>';
  const discoveryLink = path === "/explore"
    ? '<nav aria-label="Academic collections"><ul class="space-y-2">' + academicDiscoveryLinks.map(({ path, label }) =>
      `<li><a class="text-primary underline" href="${escapeHtml(path)}">${escapeHtml(label)}</a></li>`).join("") + '</ul></nav>'
    : browseLink;
  const accessSteps = path === "/how-it-works"
    ? '<ol class="list-decimal space-y-5 pl-6">' + accessGuide.steps.map(({ title, description, helper }) =>
      `<li><h2 class="font-semibold">${escapeHtml(title)}</h2><p>${escapeHtml(description)}</p>${
        helper ? `<p>${escapeHtml(helper.question)} <a class="text-primary underline" href="${escapeHtml(helper.path)}">${escapeHtml(helper.label)}</a>.</p>` : ""
      }</li>`).join("") + '</ol>'
    : "";
  const body = path === "/"
    ? `<div id="root" data-homepage-year="${homepage.year}">${homepage.markup}</div>`
    : `
    <div id="root">
      <main class="mx-auto max-w-4xl space-y-4 px-4 py-8 sm:px-8">
        <nav aria-label="Primary" class="flex flex-wrap gap-4 text-primary">
          <a href="/">StudyKarle</a>
          <a href="/features">Features</a>
          <a href="/how-it-works">How It Works</a>
          <a href="/about">About</a>
          <a href="/contact">Contact</a>
        </nav>
        <h1 class="font-headline-lg text-headline-lg">${escapeHtml(page.heading)}</h1>
        <p>${escapeHtml(page.intro)}</p>
        ${accessSteps + discoveryLink}
      </main>
    </div>`;
  return removeSchemaScript(base)
    .replace(/<title>[\s\S]*?<\/title>/, "")
    .replace(/<meta name="description"[\s\S]*?\/>/, "")
    .replace(/<meta name="robots"[\s\S]*?\/>/g, "")
    .replace(/<meta name="twitter:[^"]+"[\s\S]*?\/>/g, "")
    .replace(/<meta property="og:[^"]+"[\s\S]*?\/>/g, "")
    .replace(/<link rel="canonical"[\s\S]*?\/>/g, "")
    .replace(/<body>[\s\S]*?<\/body>/, () => `<body>${body}</body>`)
    .replace("</head>", () => `${head}${path === "/" ? '\n    <script src="/homepage-route.js"></script>' : ""}\n  </head>`);
}

for (const [path, page] of Object.entries(pages)) {
  const directory = path === "/" ? new URL("", root) : new URL(`.${path}/`, root);
  await mkdir(directory, { recursive: true });
  await writeFile(new URL("index.html", directory), renderPage(path, page));
}

// Search results intentionally stay out of the index, including before React starts.
const searchDirectory = new URL("./explore/search/", root);
await mkdir(searchDirectory, { recursive: true });
await writeFile(new URL("index.html", searchDirectory), renderPage("/explore/search", {
  title: "Search Academic Resources | StudyKarle",
  description: "Search StudyKarle for academic notes, subjects, and folders.",
  heading: "Search resources",
  intro: "Search for academic notes, subjects, and folders on StudyKarle.",
  noindex: true,
}));

// Give server-rendered catalog pages a stable URL for this build's Vite entry.
const entry = base.match(/<script\b[^>]*type="module"[^>]*src="(\/assets\/[^"]+)"[^>]*>/)?.[1];
if (!entry) throw new Error("Missing Vite entry for resource pages");
const styles = Array.from(base.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*href="(\/assets\/[^"]+)"/g), (match) => match[1]);
if (!styles.length) throw new Error("Missing Vite styles for resource pages");
const resourceBootstrap = `
${checkPublicCatalog.toString()}
const preload = document.createElement("link");
preload.rel = "modulepreload";
preload.href = ${JSON.stringify(entry)};
document.head.appendChild(preload);

const stylesReady = ${JSON.stringify(styles)}.map((href) => new Promise((resolve) => {
  const stylesheet = document.createElement("link");
  stylesheet.rel = "stylesheet";
  stylesheet.href = href;
  stylesheet.onload = resolve;
  stylesheet.onerror = resolve;
  document.head.appendChild(stylesheet);
}));

// Preserve public HTML when a reader cannot fetch the catalog API.
checkPublicCatalog(document, window.location, window.fetch.bind(window))
  .then(async (result) => {
    if (result.state === "keep-server") return;
    if (result.state === "enhance") {
      if (window.location.pathname !== result.path) return;
      window.__studykarlePublicCatalogBoot = result;
      setTimeout(() => { delete window.__studykarlePublicCatalogBoot; }, 15_000);
    }
    if (result.state === "unavailable") {
      const root = document.getElementById("root");
      const notice = document.createElement("main");
      const heading = document.createElement("h1");
      const link = document.createElement("a");
      heading.textContent = "Resource not found";
      link.href = "/explore";
      link.textContent = "Browse Resources";
      notice.append(heading, link);
      root.replaceChildren(notice);
      document.querySelector('meta[name="robots"]')?.setAttribute("content", "noindex, nofollow");
      document.querySelector('link[rel="canonical"]')?.remove();
      document.title = "Resource not found | StudyKarle";
      return;
    }
    await Promise.all(stylesReady);
    return import(${JSON.stringify(entry)});
  });
`;
await Promise.all(["resource-app-v2.js", "resource-app.js"].map((name) =>
  writeFile(new URL(name, root), resourceBootstrap)));
