const express = require("express");
const multer = require("multer");
const paymentController = require("../controllers/paymentController");
const authenticate = require("../middleware/authenticate");
const requirePasswordChange = require("../middleware/requirePasswordChange");
const authorize = require("../middleware/authorize");
const { authenticatedActionLimiter, guestCheckoutLimiter, guestSubmitLimiter } = require("../middleware/rateLimiter");
const { MAX_PROOF_BYTES } = require("../config/paymentConfig");

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PROOF_BYTES },
});

// Payment status, checkout capabilities and proof responses are private,
// including guest responses and errors before a session exists.
router.use("/payments", (req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  next();
});

router.post("/payments/guest/checkout", guestCheckoutLimiter, paymentController.guestCheckout);
router.post("/payments/guest/refresh", guestCheckoutLimiter, paymentController.guestRefresh);
router.post("/payments/guest/submit", guestSubmitLimiter, upload.single("screenshot"), paymentController.guestSubmit);

router.use("/payments", authenticate, requirePasswordChange, authenticatedActionLimiter);

router.get("/payments/offer", paymentController.offer);
router.get("/payments/access", paymentController.access);
router.get("/payments/me", paymentController.me);
router.get("/payments/checkout", authorize("student"), paymentController.previewCheckout);
router.post("/payments/checkout", authorize("student"), paymentController.checkout);
router.post("/payments/submit", authorize("student"), upload.single("screenshot"), paymentController.submit);
router.get("/payments/:id", paymentController.getMine);

module.exports = router;
