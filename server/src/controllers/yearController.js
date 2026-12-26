const yearModel = require("../models/yearModel");
const semesterModel = require("../models/semesterModel");
const subjectModel = require("../models/subjectModel");
const asyncHandler = require("../middleware/asyncHandler");
const ApiResponse = require("../utils/ApiResponse");
const ApiError = require("../utils/ApiError");

function academicView(row) {
  return {
    id: row.id, label: row.label, name: row.name, order_index: row.order_index,
    year_id: row.year_id, subject_id: row.subject_id, parent_unit_id: row.parent_unit_id,
    created_at: row.created_at, updated_at: row.updated_at, note_count: row.note_count,
    total_count: row.total_count, ...(row.children && { children: row.children.map(academicView) }),
  };
}
module.exports = {
  listYears: asyncHandler(async function (req, res) {
    const years = await yearModel.findAll();
    return ApiResponse.ok(res, years.map(academicView));
  }),

  listSemesters: asyncHandler(async function (req, res) {
    const yearId = parseInt(req.params.yearId, 10);
    if (isNaN(yearId)) {
      throw ApiError.badRequest("Invalid year id");
    }

    const year = await yearModel.findById(yearId);
    if (!year) {
      throw ApiError.notFound("Year not found");
    }

    const semesters = await semesterModel.findByYearId(yearId);
    return ApiResponse.ok(res, { year: academicView(year), semesters: semesters.map(academicView) });
  }),

  getSubjectUnits: asyncHandler(async function (req, res) {
    const subjectId = parseInt(req.params.subjectId, 10);
    if (isNaN(subjectId)) {
      throw ApiError.badRequest("Invalid subject id");
    }

    const subject = await subjectModel.findById(subjectId);
    if (!subject) {
      throw ApiError.notFound("Subject not found");
    }

    const unitModel = require("../models/unitModel");
    const units = await unitModel.findTreeBySubjectId(subjectId);
    return ApiResponse.ok(res, units.map(academicView));
  }),
};
