const asyncHandler = require("../middleware/asyncHandler");
const ApiResponse = require("../utils/ApiResponse");
const library = require("../services/publicLibraryService");
const { metadataForPage, lookup } = require("../services/resourceSeoService");
const { PLACEHOLDER_SVG } = require("../services/thumbnailService");
const { assertReadable } = require("../services/academicReviewHold");
const { createPublicMetadataCache } = require("../services/publicMetadataCache");
const { publicThumbnailUrl } = require("../services/publicThumbnailDelivery");

const cache = createPublicMetadataCache();
async function catalogPage(kind, id) {
  assertReadable(id);
  return cache(kind + ":" + id, async function () {
    const data = await lookup(kind, id);
    return { ...data, seo: await metadataForPage(data) };
  }, false);
}

module.exports = {
  root: asyncHandler(async function (req, res) { res.set("Cache-Control", "no-store"); return ApiResponse.ok(res, await cache("root", library.root)); }),
  folder: asyncHandler(async function (req, res) {
    res.set("Cache-Control", "no-store");
    return ApiResponse.ok(res, await catalogPage("folder", req.params.nodeId));
  }),
  file: asyncHandler(async function (req, res) {
    res.set("Cache-Control", "no-store");
    return ApiResponse.ok(res, await catalogPage("file", req.params.nodeId));
  }),
  search: asyncHandler(async function (req, res) {
    res.set("Cache-Control", "no-store");
    return ApiResponse.ok(res, { items: await library.search(req.query.q) });
  }),
  thumbnail: asyncHandler(async function (req, res) {
    res.set("Cache-Control", "no-store");
    // Reuse the public SEO lookup to reject nodes outside the configured library.
    assertReadable(req.params.nodeId);
    const { node } = await lookup("file", req.params.nodeId);
    res.set("X-Content-Type-Options", "nosniff");
    res.set("Content-Disposition", "inline");
    res.set("Referrer-Policy", "no-referrer");
    const cdn = publicThumbnailUrl(node.nodeId);
    if (cdn) return res.redirect(302, cdn);
    // An independent generic illustration, not a Drive image or document page.
    return res.type("image/svg+xml").end(PLACEHOLDER_SVG);
  }),
};
