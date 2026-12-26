const express = require("express");
const helmet = require("helmet");
const { CLOUDINARY_ORIGIN, publicThumbnailUrl } = require("../services/publicThumbnailDelivery");
const catalogCsp = helmet.contentSecurityPolicy({
  useDefaults: true,
  directives: { imgSrc: ["'self'", "data:", CLOUDINARY_ORIGIN] },
});
const { publicApiLimiter } = require("../middleware/rateLimiter");
const asyncHandler = require("../middleware/asyncHandler");
const resourceSeo = require("../services/resourceSeoService");

const router = express.Router();
const env = require("../config/env");

// Staging and other non-production backends must never be indexed, even if they
// are reachable from a crawlable host. Canonical URLs still point at production.
router.use(function (req, res, next) {
  if (!env.seo.indexable) res.set("X-Robots-Tag", "noindex, nofollow");
  next();
});
const SITE_URL = "https://www.studykarle.me";
const SOCIAL_IMAGE = SITE_URL + "/social-preview.png";

const STATIC_PUBLIC_PATHS = [
  "/",
  "/explore",
  "/tools/aktu-subject-code-finder",
  "/features",
  "/how-it-works",
  "/about",
  "/contact",
  "/privacy",
  "/terms",
];

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeJsonLd(obj) {
  return JSON.stringify(obj).replace(/</g, "\\u003c");
}

function escapeXml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function renderHtmlShell(opts) {
  const canonical = opts.canonical;
  const robots = opts.noindex
    ? "noindex, nofollow"
    : "index, follow, max-image-preview:large";

  return (
    "<!doctype html>\n" +
    '<html lang="en">\n' +
    "<head>\n" +
    '  <meta charset="UTF-8" />\n' +
    '  <link rel="icon" type="image/svg+xml" href="/studykarle-logo.svg" />\n' +
    '  <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n' +
    "  <title>" + escapeHtml(opts.title) + "</title>\n" +
    '  <meta name="description" content="' + escapeHtml(opts.description) + '" />\n' +
    '  <meta name="robots" content="' + robots + '" />\n' +
    '  <link rel="canonical" href="' + escapeHtml(canonical) + '" />\n' +
    '  <meta property="og:type" content="website" />\n' +
    '  <meta property="og:title" content="' + escapeHtml(opts.title) + '" />\n' +
    '  <meta property="og:description" content="' + escapeHtml(opts.description) + '" />\n' +
    '  <meta property="og:url" content="' + escapeHtml(canonical) + '" />\n' +
    '  <meta property="og:image" content="' + escapeHtml(SOCIAL_IMAGE) + '" />\n' +
    '  <meta property="og:image:secure_url" content="' + escapeHtml(SOCIAL_IMAGE) + '" />\n' +
    '  <meta property="og:image:type" content="image/png" />\n' +
    '  <meta property="og:image:width" content="1200" />\n' +
    '  <meta property="og:image:height" content="630" />\n' +
    '  <meta property="og:site_name" content="StudyKarle" />\n' +
    '  <meta property="og:locale" content="en_IN" />\n' +
    '  <meta name="twitter:card" content="summary_large_image" />\n' +
    '  <meta name="twitter:title" content="' + escapeHtml(opts.title) + '" />\n' +
    '  <meta name="twitter:description" content="' + escapeHtml(opts.description) + '" />\n' +
    '  <meta name="twitter:image" content="' + escapeHtml(SOCIAL_IMAGE) + '" />\n' +
    '  <meta name="twitter:image:alt" content="StudyKarle academic resources" />\n' +
    '  <script id="studykarle-schema" type="application/ld+json">' +
    safeJsonLd(opts.schema) +
    "</script>\n" +
    "  <style>" +
    "body{margin:0}" +
    ".catalog-fallback{min-height:100vh;font-family:Inter,system-ui,sans-serif;color:#111827;background:#f8fafc;font-size:16px;line-height:24px}" +
    ".catalog-fallback header,.catalog-fallback main,.catalog-fallback footer{box-sizing:border-box;max-width:960px;margin:0 auto;padding:24px 16px}" +
    ".catalog-fallback header{min-height:64px;padding:8px 16px;display:flex;gap:12px;justify-content:space-between;align-items:center;background:#fff}" +
    ".catalog-fallback header nav{text-align:right;font-size:14px;line-height:20px}" +
    ".catalog-fallback main>nav{min-height:44px;align-content:center;margin-bottom:16px;font-size:14px;overflow-wrap:anywhere}" +
    ".catalog-fallback h1{margin:0 0 4px;font-size:28px;font-weight:600;line-height:36px;letter-spacing:-.01em;overflow-wrap:anywhere}" +
    ".catalog-fallback p{margin:0;font-size:16px;line-height:24px}" +
    ".catalog-fallback h2{margin:32px 0 16px;font-size:20px;font-weight:600;line-height:28px}" +
    ".catalog-fallback a{color:#2563eb;text-decoration:none}.catalog-fallback a:hover{text-decoration:underline}" +
    ".catalog-fallback [data-study-guide]{max-width:48rem;overflow-wrap:anywhere}" +
    ".catalog-fallback [data-study-guide] a{display:inline-block;padding:4px 0;text-decoration:underline}" +
    ".catalog-fallback .card{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:16px}" +
    ".catalog-fallback .cta{display:inline-block;margin-top:12px;padding:10px 18px;border-radius:8px;background:#2563eb;color:#fff;font-weight:600}" +
    ".catalog-fallback ul.items{list-style:none;margin:0;padding:0;display:grid;gap:10px}" +
    "</style>\n" +
    '<script type="module" src="/resource-app-v2.js"></script>\n' +
    "</head>\n" +
    '<body><div id="root" data-catalog-path="' + escapeHtml(opts.path) +
    '" data-catalog-heading="' + escapeHtml(opts.heading) +
    '" data-catalog-answer="' + escapeHtml(opts.answer) + '"><div class="catalog-fallback">\n' +
    '  <header><a href="' + SITE_URL + '/"><strong>StudyKarle</strong></a>' +
    '<nav aria-label="Primary"><a href="' + SITE_URL + '/explore">Browse Resources</a> &middot; ' +
    '<a href="' + SITE_URL + '/how-it-works">How It Works</a> &middot; ' +
    '<a href="' + SITE_URL + '/signup">Sign Up</a></nav></header>\n' +
    "  <main>\n" +
    opts.bodyHtml +
    "\n  </main>\n" +
    '  <footer><p>&copy; StudyKarle &middot; <a href="' + SITE_URL + '/explore">Browse Resources</a> &middot; ' +
    '<a href="' + SITE_URL + '/privacy">Privacy</a> &middot; <a href="' + SITE_URL + '/terms">Terms</a></p></footer>\n' +
    "</div></div></body>\n" +
    "</html>\n"
  );
}

const XML_DECLARATION = '<?xml version="1.0" encoding="UTF-8"?>\n';
const SITEMAP_NS = ' xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"';
const SITEMAP_PAGE_SIZE = 10000;
const PUBLIC_CACHE = "public, max-age=0, s-maxage=300";

router.get("/sitemap.xml", publicApiLimiter, asyncHandler(async function (req, res) {
  const entries = env.seo.indexable
    ? STATIC_PUBLIC_PATHS.map((path) => ({ path })).concat(await resourceSeo.publicSitemapResources())
    : [];
  // An empty catalog is still a valid, empty first page rather than a 404.
  const pageCount = Math.max(1, Math.ceil(entries.length / SITEMAP_PAGE_SIZE));
  const requestedPage = req.query.page;
  const page = Number(requestedPage ?? 1);

  res.type("application/xml");
  if (!Number.isInteger(page) || typeof requestedPage === "object" || page < 1 || page > pageCount) {
    return res.status(404).set("Cache-Control", "no-store").send(XML_DECLARATION + "<urlset" + SITEMAP_NS + "/>");
  }
  res.set("Cache-Control", PUBLIC_CACHE);
  if (requestedPage === undefined && pageCount > 1) {
    const pages = Array.from({ length: pageCount }, (_, index) =>
      "<sitemap><loc>" + SITE_URL + "/sitemap.xml?page=" + (index + 1) + "</loc></sitemap>");
    return res.send(XML_DECLARATION + "<sitemapindex" + SITEMAP_NS + ">\n" + pages.join("\n") + "\n</sitemapindex>");
  }
  const urls = entries.slice((page - 1) * SITEMAP_PAGE_SIZE, page * SITEMAP_PAGE_SIZE).map(({ path, lastmod }) =>
    "<url><loc>" + escapeXml(SITE_URL + path) + "</loc>" +
    (lastmod ? "<lastmod>" + escapeXml(lastmod) + "</lastmod>" : "") + "</url>");
  return res.send(XML_DECLARATION + "<urlset" + SITEMAP_NS + ">\n" + urls.join("\n") + "\n</urlset>");
}));

function internalLink(path, name) {
  return '<a href="' + escapeHtml(path) + '">' + escapeHtml(name) + "</a>";
}

function renderResource(kind) {
  return asyncHandler(async function (req, res) {
    const { id, slug } = req.params;
    let data;
    try {
      data = await resourceSeo.publicPage(kind, id);
    } catch (error) {
      if (error.statusCode !== 404) throw error;
      return res.status(404).set({
        "Cache-Control": "no-store",
        "X-Robots-Tag": "noindex, nofollow",
      }).type("html").send('<!doctype html><html lang="en"><title>Resource not found | StudyKarle</title><main><h1>Resource not found</h1><p><a href="/explore">Browse Resources</a></p></main></html>');
    }

    if (slug !== data.node.slug) {
      const meta = data.seo;
      if (meta.noindex) res.set("X-Robots-Tag", "noindex, nofollow");
      return res.redirect(301, meta.path);
    }
    const meta = data.seo;
    // Keep the transport directive in sync with the generated HTML, including aliases.
    if (meta.noindex) res.set("X-Robots-Tag", "noindex, nofollow");

    const canonical = SITE_URL + meta.path;
    const crumbs = meta.breadcrumbItems.slice(0, -1).map(({ path, name }) => internalLink(path, name));
    const context = data.ancestors.map((item) => item.name).join(" / ");
    const children = kind === "folder" ? [...data.folders, ...data.files] : [];
    const jump = children.length && meta.studySections ? '<a href="#folder-contents">Jump to all resources</a>' : "";
    const listing = children.length ? '<h2' + (jump ? ' id="folder-contents"' : '') + '>Resources in this folder</h2><ul class="items">' +
      children.map((node) => {
        const label = meta.folderLabels && Object.hasOwn(meta.folderLabels, node.nodeId)
          ? meta.folderLabels[node.nodeId] : node.name;
        return '<li class="card">' + internalLink(resourceSeo.resourcePath(node), label) + "</li>";
      }).join("") + "</ul>" : "";
    const fileDetails = kind === "file" ? '<dl><dt>Format</dt><dd>' + escapeHtml(data.node.mimeType || "File") +
      '</dd></dl><p>' + escapeHtml(meta.accessNotice) +
      '</p><a class="cta" href="/access/guest?resource=' + encodeURIComponent(id) + '">Open File</a>' : "";
    const fileSummary = meta.fileSummary
      ? '<p>' + escapeHtml(meta.fileSummary.intro) + '</p>' + (meta.studySections ? fileDetails : "") +
        '<section aria-labelledby="file-topics"><h2 id="file-topics">What’s inside</h2><ul>' +
        meta.fileSummary.topics.map((topic) => "<li>" + escapeHtml(topic) + "</li>").join("") + "</ul></section>"
      : "";
    const guide = meta.studySections?.length ? '<div data-study-guide>' +
      meta.studySections.map(({ heading, text, source, links }) =>
        "<section><h2>" + escapeHtml(heading) + "</h2>" +
        (text ? "<p>" + escapeHtml(text) + "</p>" : "") +
        "<ul>" + links.map(({ path, label }) => "<li>" + internalLink(path, label) + "</li>").join("") +
        "</ul>" + (source ? '<a rel="noreferrer" href="' + escapeHtml(source.href) + '">' +
          escapeHtml(source.label) + '</a>' : "") + "</section>"
      ).join("") + "</div>" : "";
    const answer = meta.answer ? "<p>" + escapeHtml(meta.answer) + "</p>" : "";
    const bodyHtml = '<nav aria-label="Academic location">' + crumbs.join(" / ") + "</nav>" +
      "<h1>" + escapeHtml(meta.heading || data.node.name) + "</h1>" +
      (context ? "<p>" + escapeHtml(context) + "</p>" : "") + answer +
      (kind === "folder" ? jump + guide + listing : fileSummary + (meta.studySections && meta.fileSummary ? "" : fileDetails) + guide);
    const schema = {
      "@context": "https://schema.org",
      "@graph": [{
        "@type": meta.pageType,
        "@id": canonical + "#webpage",
        url: canonical,
        name: meta.title,
        description: meta.description,
        breadcrumb: { "@id": canonical + "#breadcrumbs" },
      }, ...meta.extraGraph],
    };
    const sendHtml = () => res.type("html").set("Cache-Control", PUBLIC_CACHE)
      .send(renderHtmlShell({ ...meta, canonical, schema, bodyHtml }));
    // The SEO shell can navigate between catalog pages client-side. Only its
    // image directive changes, and only while approved CDN receipts exist.
    return publicThumbnailUrl.active ? catalogCsp(req, res, sendHtml) : sendHtml();
  });
}

router.get("/academic/:collection", publicApiLimiter, asyncHandler(async function (req, res) {
  const destination = await resourceSeo.academicDestination(req.params.collection);
  // A temporary redirect allows renamed/moved/ambiguous collections to
  // recover without a permanently cached wrong academic destination.
  return res.set("Cache-Control", "no-store").redirect(302, destination);
}));

router.get("/folder/:id/:slug", publicApiLimiter, renderResource("folder"));
router.get("/resource/:id/:slug", publicApiLimiter, renderResource("file"));

module.exports = router;
