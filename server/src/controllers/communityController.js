const asyncHandler = require("../middleware/asyncHandler");
const ApiResponse = require("../utils/ApiResponse");
const service = require("../services/communitySubmissionService");
const driveService = require("../services/driveService");
// The private review object identifier is never needed by the admin UI.
function submissionView(row) {
  return {
    id: row.id, title: row.title, student_name: row.student_name, student_email: row.student_email,
    original_filename: row.original_filename, mime_type: row.mime_type, size_bytes: row.size_bytes,
    status: row.status, review_note: row.review_note, reviewed_at: row.reviewed_at,
    created_at: row.created_at, updated_at: row.updated_at,
  };
}
module.exports = {
  submit: asyncHandler(async function (req, res) {
    const row = await service.create(req.user || null, req.body && req.body.title, req.file);
    return ApiResponse.created(res, { id: row.id, status: row.status });
  }),
  list: asyncHandler(async function (req, res) { return ApiResponse.ok(res, { submissions: (await service.list(req.query.status)).map(submissionView) }); }),
  update: asyncHandler(async function (req, res) { return ApiResponse.ok(res, submissionView(await service.update(req.params.id, req.body && req.body.status, req.body && req.body.note, req.user.id))); }),
  download: asyncHandler(async function (req, res) {
    const row = await service.download(req.params.id);
    res.attachment(row.original_filename).type(row.mime_type).set("Cache-Control", "private, no-store");
    await driveService.streamFile(row.drive_file_id, res);
  }),
};
