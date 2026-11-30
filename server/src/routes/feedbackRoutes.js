const express = require("express");
const authenticate = require("../middleware/authenticate");
const authorize = require("../middleware/authorize");
const { authenticatedActionLimiter } = require("../middleware/rateLimiter");
const controller = require("../controllers/feedbackController");
const router = express.Router();
router.post("/feedback", authenticate, authorize("student"), authenticatedActionLimiter, controller.create);
module.exports = router;
