const bcrypt = require("bcryptjs");
const db = require("../config/db");
const userModel = require("../models/userModel");
const otpService = require("./otpService");
const pdfActivityService = require("./pdfActivityService");
const passwordResetAuthorizationModel = require("../models/passwordResetAuthorizationModel");
const disposableEmailService = require("./disposableEmailService");
const ApiError = require("../utils/ApiError");
const { normalizeEmail } = require("../utils/email");
const { hmacSha256, randomToken } = require("../utils/cryptoHash");

const GENERIC_OTP_SENT =
  "If an eligible account exists for this email, a reset code has been sent.";
const RESET_TOKEN_TTL_MS = 10 * 60 * 1000;
const SALT_ROUNDS = 10;

function hashResetToken(token) {
  return hmacSha256("reset:" + token);
}

module.exports = {
  GENERIC_OTP_SENT: GENERIC_OTP_SENT,

  async requestReset(email) {
    const normalized = normalizeEmail(email);
    if (disposableEmailService.isDisposableEmail(normalized)) {
      return { message: GENERIC_OTP_SENT };
    }
    const user = await userModel.findByEmail(normalized);
    if (!user || !user.password_hash) {
      return { message: GENERIC_OTP_SENT };
    }

    await otpService.requestPasswordResetOtp(normalized);
    // Only the initial, accepted request counts. A dashboard write must
    // neither delay nor change the public response to a recovery request.
    void pdfActivityService.recordPasswordResetRequest(user.id);

    return { message: GENERIC_OTP_SENT, email: normalized };
  },

  async resendReset(email) {
    const normalized = normalizeEmail(email);
    if (disposableEmailService.isDisposableEmail(normalized)) {
      return { message: GENERIC_OTP_SENT };
    }
    const user = await userModel.findByEmail(normalized);
    if (!user || !user.password_hash) {
      return { message: GENERIC_OTP_SENT };
    }

    try {
      await otpService.resendPasswordResetOtp(normalized);
    } catch (err) {
      if (err.statusCode === 404) {
        return { message: GENERIC_OTP_SENT };
      }
      throw err;
    }

    return { message: GENERIC_OTP_SENT, email: normalized };
  },

  async verifyResetOtp(email, otp) {
    const normalized = normalizeEmail(email);
    if (disposableEmailService.isDisposableEmail(normalized)) {
      throw ApiError.unauthorized("Invalid verification code");
    }
    const user = await userModel.findByEmail(normalized);
    if (!user || !user.password_hash) {
      throw ApiError.unauthorized("Invalid verification code");
    }

    const result = await db.transaction(async (trx) => {
      // Serialize authorization issuance and redemption for this account.
      const lockedUser = await userModel.findById(user.id, trx);
      if (!lockedUser?.password_hash || lockedUser.email !== normalized) {
        throw ApiError.unauthorized("Invalid verification code");
      }
      try {
        await otpService.verifyPasswordResetOtp(normalized, otp, trx);
      } catch (err) {
        // An incorrect code must still commit its attempt count.
        if (err instanceof ApiError && err.statusCode === 401) return { error: err };
        throw err;
      }

      const token = randomToken(32);
      const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);
      await passwordResetAuthorizationModel.consumeAllForUser(user.id, trx);
      await passwordResetAuthorizationModel.create({
        userId: user.id,
        tokenHash: hashResetToken(token),
        expiresAt: expiresAt,
      }, trx);

      return { resetToken: token, expiresAt: expiresAt.toISOString() };
    });
    if (result.error) throw result.error;
    return result;
  },

  async resetPassword(resetToken, newPassword) {
    if (!resetToken) {
      throw ApiError.unauthorized("Reset authorization is invalid or expired");
    }

    const record = await passwordResetAuthorizationModel.findValidByHash(
      hashResetToken(resetToken)
    );
    if (!record) {
      throw ApiError.unauthorized("Reset authorization is invalid or expired");
    }

    const newHash = await bcrypt.hash(newPassword, SALT_ROUNDS);
    const { email, firstSetup } = await db.transaction(async (trx) => {
      // Lock the account first so different tokens cannot claim rows for the
      // same user while another reset is invalidating those rows.
      const user = await userModel.findById(record.user_id, trx);
      if (!user) {
        throw ApiError.unauthorized("Reset authorization is invalid or expired");
      }
      if (!user.password_hash) {
        throw ApiError.badRequest(
          "This account uses Google sign-in and cannot set a password this way."
        );
      }
      if (!(await passwordResetAuthorizationModel.consume(record.id, trx))) {
        throw ApiError.unauthorized("Reset authorization is invalid or expired");
      }

      const updated = user.must_change_password
        ? await userModel.completeTemporaryPasswordChange(user.id, newHash, undefined, trx)
        : await userModel.updatePassword(user.id, newHash, true, trx);
      if (!updated) {
        throw ApiError.internal("Password update failed");
      }

      await passwordResetAuthorizationModel.consumeAllForUser(user.id, trx);
      await otpService.invalidatePasswordResetOtps(user.email, trx);
      return { email: user.email, firstSetup: user.role === "student" && user.must_change_password };
    });

    if (firstSetup) await pdfActivityService.recordFirstPasswordSet(record.user_id);
    try {
      const { sendEmail } = require("./emailService");
      await sendEmail({
        to: email,
        subject: "Your StudyKarle password was changed",
        html: "<p>Your StudyKarle password was changed successfully. If you did not do this, contact support immediately.</p>",
        text: "Your StudyKarle password was changed successfully. If you did not do this, contact support immediately.",
      });
    } catch (err) {
      // Password is already updated; do not fail the request on notify errors.
    }

    return { updated: true };
  },
};
