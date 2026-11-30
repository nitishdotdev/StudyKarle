const express = require("express");
const multer = require("multer");
const env = require("../config/env");
const ApiError = require("../utils/ApiError");
const controller = require("../controllers/communityController");
const authenticate = require("../middleware/authenticate");
const { communityUploadLimiter, authenticatedActionLimiter } = require("../middleware/rateLimiter");

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.community.maxBytes, fields: 1, files: 1, parts: 3, fieldSize: 1024 },
});

function identifyContributor(req, res, next) {
  if (!req.cookies?.[env.cookieName]) return next();
  return authenticate(req, res, (error) => {
    // An expired or revoked session does not remove access to this public route.
    if (error instanceof ApiError && error.statusCode === 401) return next();
    if (error) return next(error);
    return authenticatedActionLimiter(req, res, next);
  });
}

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

router.post("/community-submissions", communityUploadLimiter, identifyContributor, parseSubmission, controller.submit);
module.exports = router;
