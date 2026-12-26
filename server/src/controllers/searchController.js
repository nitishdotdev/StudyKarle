const searchService = require("../services/searchService");
const appResource = require("../services/applicationResourceView");
const asyncHandler = require("../middleware/asyncHandler");
const ApiResponse = require("../utils/ApiResponse");

module.exports = {
  search: asyncHandler(async function (req, res) {
    const query = req.query.q;
    const result = await searchService.searchLibrary(req.user, query, req.query);
    res.set("Cache-Control", "private, no-store");
    return ApiResponse.ok(res, await appResource.searchHits(result.items), result.meta);
  }),
};
