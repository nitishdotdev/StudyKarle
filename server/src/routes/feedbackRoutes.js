const express = require("express");
const authenticate = require("../middleware/authenticate");
const authorize = require("../middleware/authorize");
const { publicApiLimiter, authenticatedActionLimiter } = require("../middleware/rateLimiter");
const controller = require("../controllers/feedbackController");
const router = express.Router();
// IP-based limit runs before authentication and authorization; the
// per-user limit then bounds authenticated submissions.
router.post(
  "/feedback",
  publicApiLimiter,
  authenticate,
  authorize("student"),
  authenticatedActionLimiter,
  controller.create
);
module.exports = router;
