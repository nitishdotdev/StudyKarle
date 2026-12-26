const express = require("express");
const multer = require("multer");
const env = require("../config/env");
const ApiError = require("../utils/ApiError");
const controller = require("../controllers/communityController");
const authenticate = require("../middleware/authenticate");
const authorize = require("../middleware/authorize");
const { communityUploadLimiter, authenticatedActionLimiter } = require("../middleware/rateLimiter");

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fieldNestingDepth: 0, fieldArrayIndexLimit: 0, fieldNameSize: 100, fileSize: env.community.maxBytes, fields: 1, files: 1, parts: 3, fieldSize: 1024 },
});

const singleFile = upload.single("file");
function parseSubmission(req, res, next) {
  singleFile(req, res, (error) => {
    if (error instanceof multer.MulterError) {
      return next(ApiError.badRequest(error.code === "LIMIT_FILE_SIZE"
        ? "The notes file exceeds the community upload size limit."
        : "Submit one notes title and one file."));
    }
    return next(error);
  });
}

// Community Upload is limited to authenticated students: anonymous or invalid
// sessions get 401 from authenticate, other roles get 403 from authorize.
// Authentication runs before the file is buffered.
router.post(
  "/community-submissions",
  communityUploadLimiter,
  authenticate,
  authorize("student"),
  authenticatedActionLimiter,
  parseSubmission,
  controller.submit,
);
module.exports = router;
