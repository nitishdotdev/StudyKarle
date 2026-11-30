const express = require("express");
const { publicApiLimiter } = require("../middleware/rateLimiter");

const router = express.Router();
const SITE_URL = "https://www.studykarle.me";
const SOCIAL_IMAGE = SITE_URL + "/social-preview.png";

const STATIC_PUBLIC_PATHS = [
  "/",
  "/explore",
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
    '  <meta property="og:site_name" content="StudyKarle" />\n' +
    '  <meta property="og:locale" content="en_IN" />\n' +
    '  <meta name="twitter:card" content="summary_large_image" />\n' +
    '  <meta name="twitter:title" content="' + escapeHtml(opts.title) + '" />\n' +
    '  <meta name="twitter:description" content="' + escapeHtml(opts.description) + '" />\n' +
    '  <meta name="twitter:image" content="' + escapeHtml(SOCIAL_IMAGE) + '" />\n' +
    '  <script id="studykarle-schema" type="application/ld+json">' +
    safeJsonLd(opts.schema) +
    "</script>\n" +
    "  <style>" +
    "body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;margin:0;color:#111827;background:#f8fafc;line-height:1.5}" +
    "header,main,footer{max-width:960px;margin:0 auto;padding:24px 16px}" +
    "header{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #e2e8f0;background:#fff}" +
    "a{color:#2563eb;text-decoration:none}a:hover{text-decoration:underline}" +
    ".stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;margin:20px 0}" +
    ".card{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:16px}" +
    ".badge{display:inline-block;padding:2px 8px;border-radius:999px;font-size:12px;font-weight:600;background:#eff6ff;color:#1d4ed8}" +
    ".locked{background:#fef3c7;color:#92400e}" +
    ".cta{display:inline-block;margin-top:12px;padding:10px 18px;border-radius:8px;background:#2563eb;color:#fff;font-weight:600}" +
    "ul.items{list-style:none;padding:0;display:grid;gap:10px}" +
    "</style>\n" +
    "</head>\n" +
    "<body>\n" +
    '  <header><a href="' + SITE_URL + '/"><strong>StudyKarle</strong></a>' +
    '<nav aria-label="Primary"><a href="' + SITE_URL + '/explore">Browse Resources</a> &middot; ' +
    '<a href="' + SITE_URL + '/how-it-works">How It Works</a> &middot; ' +
    '<a href="' + SITE_URL + '/signup">Sign Up</a></nav></header>\n' +
    "  <main>\n" +
    opts.bodyHtml +
    "\n  </main>\n" +
    '  <footer><p>&copy; StudyKarle &middot; <a href="' + SITE_URL + '/explore">Browse Resources</a> &middot; ' +
    '<a href="' + SITE_URL + '/privacy">Privacy</a> &middot; <a href="' + SITE_URL + '/terms">Terms</a></p></footer>\n' +
    "</body>\n" +
    "</html>\n"
  );
}

router.get("/sitemap.xml", publicApiLimiter, async function (req, res) {
  const staticUrls = STATIC_PUBLIC_PATHS.map(function (path) {
    return (
      "  <url><loc>" +
      escapeXml(SITE_URL + (path === "/" ? "/" : path)) +
      "</loc></url>"
    );
  });

  res
    .type("application/xml")
    .set("Cache-Control", "no-store")
    .send(
      '<?xml version="1.0" encoding="UTF-8"?>\n' +
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
        staticUrls.join("\n") +
        "\n</urlset>\n"
    );
});

module.exports = router;
