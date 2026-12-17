const asyncHandler = require("../middleware/asyncHandler");
const ApiResponse = require("../utils/ApiResponse");
const library = require("../services/publicLibraryService");
const { metadataForPage, lookup } = require("../services/resourceSeoService");
const { PLACEHOLDER_SVG } = require("../services/thumbnailService");
const { assertReadable } = require("../services/academicReviewHold");
const { createPublicMetadataCache } = require("../services/publicMetadataCache");
const { publicThumbnailUrl } = require("../services/publicThumbnailDelivery");
const env = require("../config/env");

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
    const id = req.params.nodeId;
    const { node, parent, ancestors } = await cache("thumbnail:" + id, () => lookup("file", id), false);
    assertReadable(id);
    res.set("X-Content-Type-Options", "nosniff");
    res.set("Content-Disposition", "inline");
    res.set("Referrer-Policy", "no-referrer");
    const width = req.query.width === "160" ? 160
      : req.query.width === undefined || req.query.width === "320" ? 320 : null;
    const sourceMatches = req.query.source === undefined ||
      (!!node.modifiedTime && req.query.source === new Date(node.modifiedTime).toJSON());
    const cdn = sourceMatches && node.hasCdnThumbnail && publicThumbnailUrl({
      ...node,
      parentNodeId: parent?.nodeId || env.google.driveFolderId,
      ancestors: [...ancestors, ...(parent ? [parent] : [])],
    }, width);
    if (cdn) return res.redirect(302, cdn);
    // An independent generic illustration, not a Drive image or document page.
    return res.type("image/svg+xml").end(PLACEHOLDER_SVG);
  }),
};
