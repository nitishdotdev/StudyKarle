const express = require("express");
const authenticate = require("../middleware/authenticate");
const authorize = require("../middleware/authorize");
const controller = require("../controllers/feedbackController");
const router = express.Router();
router.post("/feedback", authenticate, authorize("student"), controller.create);
module.exports = router;
