const asyncHandler = require("../middleware/asyncHandler");
const ApiResponse = require("../utils/ApiResponse");
const service = require("../services/communitySubmissionService");
const driveService = require("../services/driveService");
module.exports = {
  submit: asyncHandler(async function (req, res) {
    const row = await service.create(req.user || null, req.body && req.body.title, req.file);
    return ApiResponse.created(res, { id: row.id, status: row.status });
  }),
  list: asyncHandler(async function (req, res) { return ApiResponse.ok(res, { submissions: await service.list(req.query.status) }); }),
  update: asyncHandler(async function (req, res) { return ApiResponse.ok(res, await service.update(req.params.id, req.body && req.body.status, req.body && req.body.note, req.user.id)); }),
  download: asyncHandler(async function (req, res) {
    const row = await service.download(req.params.id);
    res.attachment(row.original_filename).type(row.mime_type).set("Cache-Control", "private, no-store");
    await driveService.streamFile(row.drive_file_id, res);
  }),
};
