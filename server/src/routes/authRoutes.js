const express = require("express");
const authController = require("../controllers/authController");
const env = require("../config/env");
const { createTurnstileMiddleware } = require("../middleware/turnstile");
const authenticate = require("../middleware/authenticate");
const validate = require("../middleware/validate");
const {
  authLimiter,
  authIpLimiter,
  otpRequestLimiter,
  otpIpLimiter,
  sensitiveActionLimiter,
  sessionCheckLimiter,
  paymentSetupLimiter,
} = require("../middleware/rateLimiter");
const {
  loginValidator,
  requestPasswordResetValidator,
  verifyPasswordResetOtpValidator,
  resetPasswordValidator,
  googleLinkTicketValidator,
  googleLinkVerifyValidator,
  googleLinkRecoveryVerifyValidator,
} = require("../validators/authValidators");
const {
  requestOtpValidator,
  verifyOtpValidator,
  resendOtpValidator,
} = require("../validators/otpValidators");

const router = express.Router();
// Keep the same route validators and throttles as the live pre-enforcement release.
const applicationOnly = env.isProduction &&
  require("../../scripts/auth-release.cjs").applicationOnly(process.env);
const turnstile = (action) => createTurnstileMiddleware({
  required: env.isProduction && !applicationOnly,
  secretKey: applicationOnly ? "" : env.turnstile.secretKey,
  expectedHostnames: env.turnstile.allowedHostnames,
  action: action,
});

router.post(
  "/request-otp",
  otpIpLimiter,
  otpRequestLimiter,
  requestOtpValidator,
  validate,
  turnstile("auth_request_otp"),
  authController.requestOtp
);

router.post(
  "/verify-otp",
  authIpLimiter,
  sensitiveActionLimiter,
  verifyOtpValidator,
  validate,
  authController.verifyOtp
);

router.post(
  "/resend-otp",
  otpIpLimiter,
  sensitiveActionLimiter,
  resendOtpValidator,
  validate,
  turnstile("auth_resend_otp"),
  authController.resendOtp
);

router.post("/signup", authIpLimiter, turnstile("auth_signup"), authController.signup);

router.post(
  "/login",
  authIpLimiter,
  authLimiter,
  loginValidator,
  validate,
  turnstile("auth_login"),
  authController.login
);

router.post(
  "/forgot-password",
  otpIpLimiter,
  otpRequestLimiter,
  requestPasswordResetValidator,
  validate,
  turnstile("auth_forgot_password"),
  authController.requestPasswordReset
);

router.post(
  "/forgot-password/resend",
  otpIpLimiter,
  sensitiveActionLimiter,
  requestPasswordResetValidator,
  validate,
  turnstile("auth_resend_password"),
  authController.resendPasswordReset
);

router.post(
  "/forgot-password/verify",
  authIpLimiter,
  sensitiveActionLimiter,
  verifyPasswordResetOtpValidator,
  validate,
  authController.verifyPasswordResetOtp
);

router.post(
  "/reset-password",
  authIpLimiter,
  sensitiveActionLimiter,
  resetPasswordValidator,
  validate,
  authController.resetPassword
);

router.post(
  "/setup-password",
  paymentSetupLimiter,
  authController.completePaymentPasswordSetup
);

router.get("/google", authController.googleStart);
router.get("/google/callback", authController.googleCallback);

// Google account linking. The linking screen must first fetch the server-bound
// challenge context (which email / whether a password is required) using the
// opaque ticket, then submit proof of ownership. All are POST + CSRF protected.
router.post(
  "/google/link/info",
  authIpLimiter,
  googleLinkTicketValidator,
  validate,
  authController.googleLinkInfo
);

router.post(
  "/google/link/verify",
  authIpLimiter,
  authLimiter,
  sensitiveActionLimiter,
  googleLinkVerifyValidator,
  validate,
  authController.googleLinkVerify
);

router.post(
  "/google/link/recovery/request",
  otpIpLimiter,
  otpRequestLimiter,
  googleLinkTicketValidator,
  validate,
  authController.googleLinkRecoveryRequest
);

router.post(
  "/google/link/recovery/verify",
  authIpLimiter,
  sensitiveActionLimiter,
  googleLinkRecoveryVerifyValidator,
  validate,
  authController.googleLinkRecoveryVerify
);

router.post(
  "/google/complete",
  authIpLimiter,
  authLimiter,
  authController.googleComplete
);

router.post("/logout", authController.logout);
router.get("/me", sessionCheckLimiter, authenticate, authController.me);

module.exports = router;
