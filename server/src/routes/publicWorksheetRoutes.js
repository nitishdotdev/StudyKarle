const express = require("express");
const path = require("node:path");
const { createThumbnailReader, variants } = require("../services/worksheetThumbnailDelivery");
const root = path.resolve(__dirname, "../../public/worksheets");

// Only the independently authored, explicitly approved worksheet is public.
// Never mount a directory or interpolate request paths; Drive and gated catalog
// assets are not served by this router.
const files = [
  ["bcs302-cache-mapping.html", "text/html; charset=utf-8", false],
  ["bcs302-cache-mapping.pdf", "application/pdf", false],
  ...variants.map(({ width, sha }) => [`bcs302-cache-mapping-${sha.slice(0, 12)}-${width}.webp`, "image/webp", true, width, sha]),
];

function createPublicWorksheetRouter(readThumbnail = createThumbnailReader()) {
  const router = express.Router({ caseSensitive: true, strict: true });

  // Match a single path segment, then enforce exact raw-path membership.
  // No request value is ever interpolated into a filesystem location.
  router.get(/^\/[^/]+$/, (req, res, next) => {
    const asset = files.find(([filename]) => req.path === "/" + filename);
    if (!asset) return next();
    const [filename, type, immutable, width, sha] = asset;
    res.set({
      "Content-Type": type,
      "Cache-Control": immutable ? "public, max-age=31536000, immutable" : "public, max-age=300, must-revalidate",
      "X-Robots-Tag": "noindex, follow",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
    });
    if (width) res.set("ETag", '"' + sha + '"');
    const sendLocal = () => res.sendFile(filename, { root, cacheControl: false }, (error) => {
      if (error) next(error);
    });
    // HEAD/range use on-disk metadata. Both paths serve exact same encoded
    // bytes, so the fingerprint remains immutable even during a rollback.
    if (!width) return sendLocal();
    if (req.method !== "HEAD" && !req.headers.range && !req.headers["if-none-match"] && !req.headers["if-modified-since"]) {
      const image = readThumbnail.peek(width);
      if (image) {
        res.set("X-Worksheet-Image-Source", "cloudinary");
        return res.send(image);
      }
      // Serve identical local bytes now; observe CDN health off the request path.
      readThumbnail.warm(width);
    }
    res.set("X-Worksheet-Image-Source", "local");
    return sendLocal();
  });
  return router;
}

module.exports = createPublicWorksheetRouter();
module.exports.createPublicWorksheetRouter = createPublicWorksheetRouter;
