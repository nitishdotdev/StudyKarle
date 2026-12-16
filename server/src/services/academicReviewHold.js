"use strict";

const ApiError = require("../utils/ApiError");

// Private, reversible content stop; do not place real identifiers in Git.
// An invalid configuration must not silently expose a document under review.
const configured = (process.env.ACADEMIC_REVIEW_HOLD_IDS || "").trim();
const ids = configured ? [...new Set(configured.split(",").map((id) => id.trim()))] : [];
if (ids.length > 500 || !ids.every((id) => /^[A-Za-z0-9_-]{10,160}$/.test(id))) {
  throw new Error("Invalid ACADEMIC_REVIEW_HOLD_IDS configuration");
}
const held = new Set(ids);

function exclude(query, column) {
  if (ids.length) query.whereNotIn(column, ids);
}
function isHeld(id) {
  return held.has(id);
}
function assertReadable(id) {
  if (isHeld(id)) throw ApiError.notFound("Resource not found");
}

module.exports = { exclude, isHeld, assertReadable };
