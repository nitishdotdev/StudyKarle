const asyncHandler = require("../middleware/asyncHandler");
const ApiResponse = require("../utils/ApiResponse");
const library = require("../services/publicLibraryService");
const { PLACEHOLDER_SVG } = require("../services/thumbnailService");

module.exports = {
  root: asyncHandler(async function (req, res) { return ApiResponse.ok(res, await library.root()); }),
  folder: asyncHandler(async function (req, res) { return ApiResponse.ok(res, await library.folder(req.params.nodeId)); }),
  file: asyncHandler(async function (req, res) { return ApiResponse.ok(res, await library.file(req.params.nodeId)); }),
  search: asyncHandler(async function (req, res) { return ApiResponse.ok(res, { items: await library.search(req.query.q) }); }),
  thumbnail: asyncHandler(async function (req, res) {
    await library.findFile(req.params.nodeId);
    res.set("Cache-Control", "no-store");
    res.type("image/svg+xml").end(PLACEHOLDER_SVG);
  }),
};
