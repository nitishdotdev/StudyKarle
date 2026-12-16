const asyncHandler = require("../middleware/asyncHandler");
const ApiResponse = require("../utils/ApiResponse");
const library = require("../services/publicLibraryService");
const { metadataForPage, lookup } = require("../services/resourceSeoService");
const thumbnailService = require("../services/thumbnailService");

// Public card art is intentionally visible, but only raster thumbnail bytes
// are allowed. Never forward a provider URL, SVG supplied by a file, or PDF.
function rasterMime(thumb) {
  const bytes = thumb && thumb.bytes;
  if (!Buffer.isBuffer(bytes)) return null;
  const mime = String(thumb.mimeType || "").split(";")[0].trim().toLowerCase();
  if (mime === "image/png" && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return mime;
  if (mime === "image/jpeg" && bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]))) return mime;
  if (mime === "image/webp" && bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP") return mime;
  if (mime === "image/gif" && ["GIF87a", "GIF89a"].includes(bytes.toString("ascii", 0, 6))) return mime;
  return null;
}

module.exports = {
  root: asyncHandler(async function (req, res) { res.set("Cache-Control", "no-store"); return ApiResponse.ok(res, await library.root()); }),
  folder: asyncHandler(async function (req, res) {
    res.set("Cache-Control", "no-store");
    const data = await lookup("folder", req.params.nodeId);
    return ApiResponse.ok(res, { ...data, seo: await metadataForPage(data) });
  }),
  file: asyncHandler(async function (req, res) {
    res.set("Cache-Control", "no-store");
    const data = await lookup("file", req.params.nodeId);
    return ApiResponse.ok(res, { ...data, seo: await metadataForPage(data) });
  }),
  search: asyncHandler(async function (req, res) { return ApiResponse.ok(res, { items: await library.search(req.query.q) }); }),
  thumbnail: asyncHandler(async function (req, res) {
    res.set("Cache-Control", "no-store");
    // Reuse the public SEO lookup to reject nodes outside the configured library.
    const { node } = await lookup("file", req.params.nodeId);
    const thumb = await thumbnailService.getThumbnail({ drive_id: node.nodeId, modified_time: node.modifiedTime });
    const mime = rasterMime(thumb);
    res.set("X-Content-Type-Options", "nosniff");
    res.set("Content-Disposition", "inline");
    res.type(mime || "image/svg+xml").end(mime ? thumb.bytes : thumbnailService.PLACEHOLDER_SVG);
  }),
};
