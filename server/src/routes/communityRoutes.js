const express = require("express");
const multer = require("multer");
const controller = require("../controllers/communityController");
const authenticate = require("../middleware/authenticate");
const { publicApiLimiter, authenticatedActionLimiter } = require("../middleware/rateLimiter");
const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } });
router.post("/community-submissions", publicApiLimiter, upload.single("file"), function (req, res, next) {
  if (!req.cookies || !req.cookies.studykarle_token) return next();
  authenticate(req, res, function (err) { if (err) return next(err); authenticatedActionLimiter(req, res, next); });
}, controller.submit);
module.exports = router;
