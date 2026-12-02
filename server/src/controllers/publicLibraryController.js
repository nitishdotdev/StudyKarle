const asyncHandler = require("../middleware/asyncHandler");
const ApiResponse = require("../utils/ApiResponse");
const library = require("../services/publicLibraryService");
const { pageMetadata } = require("../services/resourceSeoService");
const { PLACEHOLDER_SVG } = require("../services/thumbnailService");

module.exports = {
  root: asyncHandler(async function (req, res) { res.set("Cache-Control", "no-store"); return ApiResponse.ok(res, await library.root()); }),
  folder: asyncHandler(async function (req, res) {
    res.set("Cache-Control", "no-store");
    const data = await library.folder(req.params.nodeId);
    return ApiResponse.ok(res, { ...data, seo: pageMetadata(data) });
  }),
  file: asyncHandler(async function (req, res) {
    const data = await library.file(req.params.nodeId);
    return ApiResponse.ok(res, { ...data, seo: pageMetadata(data) });
  }),
  search: asyncHandler(async function (req, res) { return ApiResponse.ok(res, { items: await library.search(req.query.q) }); }),
  thumbnail: asyncHandler(async function (req, res) {
    await library.findFile(req.params.nodeId);
    res.set("Cache-Control", "no-store");
    res.type("image/svg+xml").end(PLACEHOLDER_SVG);
  }),
};
