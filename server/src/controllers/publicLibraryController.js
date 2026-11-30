const asyncHandler = require("../middleware/asyncHandler");
const ApiResponse = require("../utils/ApiResponse");
const library = require("../services/publicLibraryService");
const thumbnailService = require("../services/thumbnailService");

module.exports = {
  root: asyncHandler(async function (req, res) { return ApiResponse.ok(res, await library.root()); }),
  folder: asyncHandler(async function (req, res) { return ApiResponse.ok(res, await library.folder(req.params.nodeId)); }),
  file: asyncHandler(async function (req, res) { return ApiResponse.ok(res, await library.file(req.params.nodeId)); }),
  search: asyncHandler(async function (req, res) { return ApiResponse.ok(res, { items: await library.search(req.query.q) }); }),
  thumbnail: asyncHandler(async function (req, res) {
    const node = await library.findFile(req.params.nodeId);
    const thumb = await thumbnailService.getThumbnail(node);
    res.set("Cache-Control", "public, max-age=3600");
    res.type(thumb.mimeType);
    res.end(thumb.bytes);
  }),
};
