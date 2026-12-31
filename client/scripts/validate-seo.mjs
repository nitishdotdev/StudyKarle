import { readFile, readdir } from "node:fs/promises";
import { accessGuide } from "../src/content/access-guide.mjs";
import { academicCollections, academicDiscoveryLinks } from "../src/content/academic-collections.mjs";

const root = new URL("../dist/", import.meta.url);

// Fail the production build if an unreviewed Vercel performance loader returns.
const assets = new URL("assets/", root);
const speedCollector = /(?:speed-insights\/(?:script\.js|vitals)|@vercel\/speed-insights|[\w-]+\.vitals\.vercel-insights\.com)/i;
for (const file of await readdir(assets)) {
  if (!file.endsWith(".js")) continue;
  const script = await readFile(new URL(file, assets), "utf8");
  if (speedCollector.test(script)) throw new Error(file + ": Vercel Speed Insights requires a reviewed privacy-safe transport");
}
const landingSource = await readFile(
  new URL("../src/pages/LandingPage.jsx", import.meta.url),
  "utf8"
);
const pages = [
  { path: "/", file: "index.html" },
  { path: "/explore", file: "explore/index.html" },
  { path: "/features", file: "features/index.html" },
  { path: "/how-it-works", file: "how-it-works/index.html" },
  { path: "/about", file: "about/index.html" },
  { path: "/contact", file: "contact/index.html" },
  { path: "/privacy", file: "privacy/index.html" },
  { path: "/terms", file: "terms/index.html" },
];
const site = "https://www.studykarle.me";
const titles = new Set();
const descriptions = new Set();

function matchOne(html, pattern, label, file) {
  const matches = html.match(pattern) || [];
  if (matches.length !== 1) {
    throw new Error(`${file}: expected one ${label}, found ${matches.length}`);
  }
  return matches[0];
}

for (const page of pages) {
  const html = await readFile(new URL(page.file, root), "utf8");
  if (speedCollector.test(html)) throw new Error(page.file + ": unexpected Vercel Speed Insights markup");
  const title = matchOne(html, /<title>[\s\S]*?<\/title>/gi, "title", page.file);
  const description = matchOne(
    html,
    /<meta name="description" content="[^"]*"\s*\/?>/gi,
    "description",
    page.file
  );
  const canonical = matchOne(
    html,
    /<link rel="canonical" href="[^"]+"\s*\/?>/gi,
    "canonical",
    page.file
  );
  matchOne(html, /<h1\b/gi, "H1", page.file);
  const h1 = matchOne(html, /<h1\b[^>]*>[\s\S]*?<\/h1>/gi, "complete H1", page.file);
  const heading = h1.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  if (!heading) throw new Error(`${page.file}: H1 must not be empty`);
  if (html.includes("/aktu-study-guide")) throw new Error(`${page.file}: retired guide link found`);
  if (page.path === "/") {
    if (!/<div id="root" data-homepage-year="\d{4}">/.test(html) ||
        !html.includes("Built for engineering students") || !html.includes("Get Started") ||
        !/<header\b/.test(html) || !/<footer\b/.test(html) ||
        !html.includes('src="/homepage-route.js"')) {
      throw new Error("Homepage must contain the complete React public layout before JavaScript runs");
    }
    matchOne(landingSource, /<h1\b/gi, "React homepage H1", "LandingPage.jsx");
    const visibleH1 = matchOne(landingSource, /<h1\b[^>]*>[\s\S]*?<\/h1>/gi, "complete React homepage H1", "LandingPage.jsx");
    const visibleHeading = visibleH1.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    if (heading !== "Engineering Notes, PYQs and Study Materials" || heading !== visibleHeading) {
      throw new Error("Homepage H1 must be descriptive and match the React heading");
    }
  }
  const schema = matchOne(
    html,
    /<script id="studykarle-schema" type="application\/ld\+json">[\s\S]*?<\/script>/gi,
    "JSON-LD graph",
    page.file
  );
  const titleValue = title.match(/<title>([\s\S]*?)<\/title>/i)[1];
  const descriptionValue = description.match(/content="([^"]*)"/i)[1];
  const canonicalValue = canonical.match(/href="([^"]*)"/i)[1];
  const schemaValue = schema.match(
    /<script id="studykarle-schema" type="application\/ld\+json">([\s\S]*?)<\/script>/i
  )[1];
  const graph = JSON.parse(schemaValue)["@graph"];

  if (!titleValue || titles.has(titleValue)) {
    throw new Error(`${page.file}: title is missing or duplicated`);
  }
  if (!descriptionValue || descriptions.has(descriptionValue)) {
    throw new Error(`${page.file}: description is missing or duplicated`);
  }
  if (canonicalValue !== site + (page.path === "/" ? "/" : page.path)) {
    throw new Error(`${page.file}: canonical URL is incorrect`);
  }
  if (
    !Array.isArray(graph) ||
    graph.map((entity) => entity["@type"]).join(",") !==
      "Organization,WebSite,WebPage"
  ) {
    throw new Error(`${page.file}: JSON-LD entity graph is invalid`);
  }

  titles.add(titleValue);
  descriptions.add(descriptionValue);
}

const explore = await readFile(new URL("explore/index.html", root), "utf8");
const llms = await readFile(new URL("llms.txt", root), "utf8");
for (const { path } of academicDiscoveryLinks) {
  if (!explore.includes(`href="${path}"`)) {
    throw new Error(`${path} must be discoverable from built Explore HTML`);
  }
}
for (const { path } of academicCollections) {
  if (!llms.includes(site + path)) throw new Error(`${path} must remain discoverable from llms.txt`);
}
if (llms.includes("/aktu-study-guide")) throw new Error("llms.txt links to the retired guide");

for (const value of ["800+", "50+", "4+", "100+"]) {
  if (!landingSource.includes(`value: "${value}"`)) {
    throw new Error(`LandingPage.jsx: approved statistic ${value} is missing`);
  }
}
for (const value of ["Aarav Sharma", "Priya Verma", "Rohan Gupta"]) {
  if (!landingSource.includes(`name: "${value}"`)) {
    throw new Error(`LandingPage.jsx: restored testimonial ${value} is missing`);
  }
}
for (const value of [
  "StudyKarle brings all my study resources together in one place",
  "It feels great to have a platform where students can access quality notes",
  "StudyKarle makes learning more accessible by helping students quickly find",
]) {
  if (!landingSource.includes(value)) {
    throw new Error("LandingPage.jsx: historical testimonial text is missing");
  }
}
if (
  !landingSource.includes('eyebrow="Student Feedback"') ||
  !landingSource.includes('? "star" : "star_border"')
) {
  throw new Error("LandingPage.jsx: historical feedback presentation is missing");
}
for (const value of ["10K+", "8+", "1K+"]) {
  if (landingSource.includes(`value: "${value}"`)) {
    throw new Error(`LandingPage.jsx: unsupported statistic ${value} is present`);
  }
}

console.log(`Validated ${pages.length} public SEO pages`);

const resourceEntry = await readFile(new URL("resource-app.js", root), "utf8");
const imports = [...resourceEntry.matchAll(/"(\/assets\/[^"]+\.(?:css|js))"/g)];
if (!imports.some((match) => match[1].endsWith(".css")) || !imports.some((match) => match[1].endsWith(".js"))) {
  throw new Error("Resource app bootstrap must load the built JavaScript and stylesheet");
}
for (const [, asset] of imports) await readFile(new URL("." + asset, root));

// Drift checks: built metadata must match the React source of truth, so the
// no-JavaScript view that crawlers see does not contradict the rendered page.
const seoSource = await readFile(new URL("../src/components/seo/Seo.jsx", import.meta.url), "utf8");
const dashboardSource = await readFile(new URL("../src/pages/DashboardPage.jsx", import.meta.url), "utf8");
const pageSources = {
  "/features": "FeaturesPage.jsx",
  "/how-it-works": "HowItWorksPage.jsx",
  "/about": "AboutPage.jsx",
  "/contact": "ContactPage.jsx",
  "/privacy": "PrivacyPage.jsx",
  "/terms": "TermsPage.jsx",
};
function readSeoFields(block) {
  const title = block.match(/title:\s*"([^"]*)"/)?.[1];
  const description = block.match(/description:\s*"([^"]*)"/)?.[1];
  if (!title || !description) throw new Error("SEO source entry is missing a title or description");
  return { title, description };
}
const publicConfig = readSeoFields(seoSource.match(/"\/": \{[\s\S]*?\n  \}/)[0]);
const guestConfig = readSeoFields(dashboardSource.match(/const GUEST_SEO_ROOT = \{[\s\S]*?\n\};/)[0]);
const expectedSeo = {};
for (const page of pages) {
  if (page.path === "/explore") {
    expectedSeo[page.path] = guestConfig;
  } else if (page.path === "/") {
    expectedSeo[page.path] = publicConfig;
  } else {
    expectedSeo[page.path] = readSeoFields(seoSource.match(new RegExp(`"${page.path}": \\{[\\s\\S]*?\\n  \\}`))[0]);
  }
}

const socialImage = site + "/social-preview.png";
const png = await readFile(new URL("../public/social-preview.png", import.meta.url));
if (png.subarray(1, 4).toString() !== "PNG") throw new Error("social-preview.png is not a PNG");
const pngWidth = png.readUInt32BE(16);
const pngHeight = png.readUInt32BE(20);
if (pngWidth !== 1200 || pngHeight !== 630) {
  throw new Error(`social-preview.png must be 1200x630, found ${pngWidth}x${pngHeight}`);
}

for (const page of pages) {
  const html = await readFile(new URL(page.file, root), "utf8");
  const pick = (pattern) => html.match(pattern)?.[1];
  const titleValue = pick(/<title>([\s\S]*?)<\/title>/i);
  const descriptionValue = pick(/<meta name="description" content="([^"]*)"/i);
  const canonicalValue = pick(/<link rel="canonical" href="([^"]+)"/i);
  const ogUrl = pick(/<meta property="og:url" content="([^"]+)"/i);
  const ogTitle = pick(/<meta property="og:title" content="([^"]*)"/i);
  const ogImage = pick(/<meta property="og:image" content="([^"]+)"/i);
  const twitterImage = pick(/<meta name="twitter:image" content="([^"]+)"/i);
  const expected = expectedSeo[page.path];

  if (titleValue !== expected.title) {
    throw new Error(`${page.file}: built title does not match the React SEO source`);
  }
  if (descriptionValue !== expected.description) {
    throw new Error(`${page.file}: built description does not match the React SEO source`);
  }
  const robotsValue = pick(/<meta name="robots" content="([^"]*)"/i);
  if (robotsValue !== "index, follow, max-image-preview:large") {
    throw new Error(`${page.file}: public page must be indexable with the standard robots directive`);
  }
  if (ogTitle !== titleValue || ogUrl !== canonicalValue) {
    throw new Error(`${page.file}: og:title or og:url does not match title and canonical`);
  }
  if (ogImage !== socialImage || twitterImage !== socialImage) {
    throw new Error(`${page.file}: social image must be the absolute HTTPS social-preview.png`);
  }
  if (
    !html.includes(`<meta property="og:image:width" content="${pngWidth}" />`) ||
    !html.includes(`<meta property="og:image:height" content="${pngHeight}" />`)
  ) {
    throw new Error(`${page.file}: og:image dimensions do not match social-preview.png`);
  }

  // The homepage H1 is split across JSX lines and is checked above, so only
  // the single-line headings of the other pages are compared here.
  if (page.path === "/how-it-works") {
    if (!html.includes(accessGuide.heading) || !accessGuide.steps.every(({ title, description }) =>
      html.includes(title) && html.includes(description))) {
      throw new Error("The public access steps must be present in the server response");
    }
  } else if (page.path !== "/") {
    const h1 = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    const sourceFile = page.path === "/explore" ? dashboardSource : await readFile(new URL("../src/pages/" + pageSources[page.path], import.meta.url), "utf8");
    if (!sourceFile.includes(h1)) {
      throw new Error(`${page.file}: built H1 "${h1}" does not appear in its React page source`);
    }
  }
}

console.log("SEO metadata matches React sources and social preview is 1200x630");

const searchHtml = await readFile(new URL("explore/search/index.html", root), "utf8");
if (!searchHtml.includes('<meta name="robots" content="noindex, nofollow" />') ||
    /rel="canonical"|property="og:url"|application\/ld\+json/.test(searchHtml) ||
    !searchHtml.includes("Search Academic Resources | StudyKarle")) {
  throw new Error("Public search must not ship homepage or indexable search metadata");
}
