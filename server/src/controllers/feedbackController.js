const db = require("../config/db");
const asyncHandler = require("../middleware/asyncHandler");
const ApiResponse = require("../utils/ApiResponse");
const ApiError = require("../utils/ApiError");
module.exports = {
  create: asyncHandler(async function (req, res) {
    const message = String(req.body && req.body.message || "").trim();
    if (message.length < 2 || message.length > 5000) throw ApiError.badRequest("Feedback message must be between 2 and 5000 characters.");
    const category = ["general", "missing_notes", "incorrect_materials", "website_issue", "feature_suggestion", "payment_access"].includes(req.body && req.body.category) ? req.body.category : "general";
    const rating = Number(req.body && req.body.rating) || null;
    if (rating && (rating < 1 || rating > 5)) throw ApiError.badRequest("Rating must be between 1 and 5.");
    const rows = await db("feedback").insert({ user_id: req.user.id, message, category, rating }).returning("*");
    return ApiResponse.created(res, rows[0]);
  }),
  list: asyncHandler(async function (req, res) {
    const q = db("feedback").join("users", "users.id", "feedback.user_id").select("feedback.*", "users.name", "users.email").orderBy("feedback.id", "desc");
    if (req.query.status) q.where("feedback.status", req.query.status);
    return ApiResponse.ok(res, { feedback: await q });
  }),
  update: asyncHandler(async function (req, res) {
    const status = req.body && req.body.status;
    if (!["new", "reviewed", "resolved"].includes(status)) throw ApiError.badRequest("Invalid feedback status.");
    const rows = await db("feedback").where({ id: req.params.id }).update({ status, reviewed_by: req.user.id, reviewed_at: db.fn.now(), updated_at: db.fn.now() }).returning("*");
    if (!rows[0]) throw ApiError.notFound("Feedback not found.");
    return ApiResponse.ok(res, rows[0]);
  }),
  remove: asyncHandler(async function (req, res) { await db("feedback").where({ id: req.params.id }).del(); return ApiResponse.ok(res, { deleted: true }); }),
};
