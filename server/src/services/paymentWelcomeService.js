const crypto = require("node:crypto");
const bcrypt = require("bcryptjs");
const db = require("../config/db");
const env = require("../config/env");
const userModel = require("../models/userModel");
const paymentModel = require("../models/paymentRequestModel");
const pdfActivityService = require("./pdfActivityService");
const resetAuthorizations = require("../models/passwordResetAuthorizationModel");
const ApiError = require("../utils/ApiError");
const logger = require("../utils/logger");
const { hmacSha256, sha256 } = require("../utils/cryptoHash");
const { isPlausibleEmail, hasKnownPaymentEmailTypo } = require("../utils/paymentEmail");

const TABLE = "payment_welcome_deliveries";
const WEBSITE = "https://www.studykarle.me";
const SETUP_TTL_MS = 12 * 60 * 60 * 1000;
const PERSONALIZED_SETUP_PREFIX = "v2:";
const CURRENT_SETUP_PREFIX = "v3:";
const DELIVERY_LEASE_MS = 2 * 60 * 1000;
const INVALID_LINK = "This setup link is invalid, expired, or already used. Use Forgot password to set a password.";
const TOKEN_FORMAT = /^[a-f0-9]{64}$/;
const unavailable = () => new ApiError(503, "Password setup is temporarily unavailable. Try again or use Forgot password.");

function eligibleAddress(payment, user) {
  // Never send a setup link to a guest-entered address other than the bound
  // student's email. Never send login email to an unapproved or non-student account.
  return payment?.status === "approved" &&
    !!user && payment.user_id === user.id &&
    user.role === "student" &&
    isPlausibleEmail(user.email) && !hasKnownPaymentEmailTypo(user.email) &&
    (!payment.guest_email || payment.guest_email.toLowerCase() === user.email)
    ? user.email : null;
}

function setupToken(nonce) {
  // A cryptographic, domain-separated secret can be reproduced on a retry from
  // its stored random nonce. No bearer token or complete URL is stored at rest.
  return hmacSha256("payment-welcome/v1:" + nonce, env.otpSecret);
}

function setupGreeting(guestName) {
  // Only a first name from the original checkout, never a mutable profile,
  // address, URL, or markup. Use the same greeting on provider retries.
  const first = String(guestName || "").trim().split(/\s+/, 1)[0];
  return /^\p{L}[\p{L}\p{M}'’-]{0,39}$/u.test(first) ? `Hi ${first},` : "Hi,";
}

function welcomeEmail(address, delivery, guestName) {
  const setup = delivery.kind === "setup";
  const href = setup
    ? WEBSITE + "/auth/setup-password#token=" + setupToken(delivery.nonce)
    : WEBSITE + "/login";
  const idempotencyKey = "payment-welcome/v1/" + delivery.payment_id + "/" + (delivery.nonce ? sha256(delivery.nonce) : "existing");
  if (setup && delivery.nonce.startsWith(CURRENT_SETUP_PREFIX)) {
    const greeting = setupGreeting(guestName);
    const escaped = greeting.replace(/\'/g, "&#39;");
    const intro = "Your payment has been approved, and your StudyKarle access is now active!";
    const next = "Set your password to log in and start exploring your study materials.";
    const details = "This one-time link is valid for 12 hours.";
    const supportUrl = "https://www.instagram.com/nitishdotdev/";
    const support = "Facing any issues? DM me on Instagram ";
    const supportEnd = " and I’ll personally help you out.";
    const button = `<a href="${href}" style="display:inline-block;background:#2144a2;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none;font-weight:bold">Set Password</a>`;
    return {
      to: address,
      subject: "Your StudyKarle access is ready 🎉",
      html: `<p>${escaped}</p><p>${intro}</p><p>${next}</p><p>${button}</p><p>${details}</p><p>${support}<a href="${supportUrl}">@nitishdotdev</a>${supportEnd}</p><p>Happy studying!<br>Nitish Kumar Singh<br>Founder, StudyKarle</p>`,
      text: `${greeting}\n\n${intro}\n\n${next}\n\nSet Password: ${href}\n\n${details}\n\n${support}@nitishdotdev (${supportUrl})${supportEnd}\n\nHappy studying!\nNitish Kumar Singh\nFounder, StudyKarle`,
      idempotencyKey,
    };
  }
  if (setup && delivery.nonce.startsWith(PERSONALIZED_SETUP_PREFIX)) {
    const greeting = setupGreeting(guestName);
    const escaped = greeting.replace(/'/g, "&#39;");
    const intro = "Your StudyKarle access is approved. Select ";
    const label = "Set up your password";
    const details = " to choose a password. This link can be used once and is valid for 12 hours. No OTP is needed.";
    const next = "Next time, sign in with this email address and the password you set.";
    const wishes = "All the best with your studies!";
    const button = `<a href="${href}" style="display:inline-block;background:#2144a2;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none;font-weight:bold">${label}</a>`;
    return {
      to: address,
      subject: "Your StudyKarle access is ready",
      html: `<p>${escaped}</p><p>${intro}${button}${details}</p><p>${next}</p><p>${wishes}<br>StudyKarle</p>`,
      text: `${greeting}\n\n${intro}${label}${details}\n\n${href}\n\n${next}\n\n${wishes}\nStudyKarle`,
      idempotencyKey,
    };
  }
  // Preserve both the existing-account sign-in and the exact provider payload
  // for retries of unexpired invitations issued before the template upgrade.
  const details = setup
    ? "This link works once and expires in 12 hours. Next time, sign in with this email and your new password."
    : "You can sign in with your existing StudyKarle account.";
  const label = setup ? "Set up my password" : "Sign in to StudyKarle";
  return {
    to: address,
    subject: setup ? "Welcome to StudyKarle! Set up your password" : "Your StudyKarle access is approved",
    html: `<p>Hi,</p><p>Your StudyKarle access is approved.</p><p>${details}</p><p><a href="${href}">${label}</a></p><p>All the best with your studies!</p><p>StudyKarle</p>`,
    text: `Hi,\n\nYour StudyKarle access is approved.\n\n${details}\n\n${label}: ${href}\n\nAll the best with your studies!\n\nStudyKarle`,
    idempotencyKey,
  };
}

async function enqueue(payment, user, newAccount, trx) {
  if (!eligibleAddress(payment, user)) return false;
  await trx(TABLE).insert({
    payment_id: payment.id,
    user_id: user.id,
    kind: newAccount ? "setup" : "existing",
    account_version: newAccount ? user.token_version || 0 : null,
  });
  return true;
}

function setupAccountIsCurrent(delivery, user) {
  return user?.role === "student" && user.must_change_password &&
    (user.token_version || 0) === delivery.account_version && !delivery.consumed_at;
}

function summary(delivery) {
  if (!delivery) return null;
  const now = Date.now();
  const leaseEnded = !delivery.last_attempt_at || (now - new Date(delivery.last_attempt_at)) >= DELIVERY_LEASE_MS;
  return {
    status: delivery.status,
    sentAt: delivery.sent_at || null,
    canRetry: !delivery.consumed_at && (delivery.status === "queued" || (leaseEnded && ["sending", "failed"].includes(delivery.status))),
    setupExpiresAt: delivery.kind === "setup" && !delivery.consumed_at ? delivery.expires_at || null : null,
  };
}

async function deliveryByPayment(id) {
  return db(TABLE).where({ payment_id: id }).first();
}

async function claim(paymentId) {
  return db.transaction(async (trx) => {
    const row = await trx(TABLE).where({ payment_id: paymentId }).forUpdate().first();
    if (!row) throw ApiError.notFound("No welcome email is queued for this payment.");
    if (!summary(row).canRetry) return { row };
    const [payment, user] = await Promise.all([
      paymentModel.findById(paymentId, trx),
      userModel.findById(row.user_id, trx),
    ]);
    const address = eligibleAddress(payment, user);
    if (!address || (row.kind === "setup" && !setupAccountIsCurrent(row, user))) {
      throw ApiError.conflict("This approval no longer needs a welcome email.");
    }
    const now = new Date();
    const update = { status: "sending", attempt_id: crypto.randomUUID(), last_attempt_at: now };
    if (row.kind === "setup" && (!row.expires_at || new Date(row.expires_at) <= now)) {
      // Version the message while keeping all 256 random bits in the existing
      // 64-character column. The bearer token and its verification are unchanged.
      update.nonce = CURRENT_SETUP_PREFIX + crypto.randomBytes(32).toString("base64url");
      update.token_hash = sha256(setupToken(update.nonce));
      update.expires_at = new Date(now.getTime() + SETUP_TTL_MS);
    }
    const [claimed] = await trx(TABLE).where({ payment_id: paymentId }).update(update).returning("*");
    return { row: claimed, address, guestName: payment.guest_name };
  });
}

// No provider request is made inside the payment transaction. Persisted status
// survives process restarts, and an admin can retry the same outbox entry.
async function deliver(paymentId) {
  if (!env.paymentWelcomeEmailEnabled) throw ApiError.conflict("Payment welcome email sending is disabled.");
  let claimed;
  try {
    claimed = await claim(paymentId);
  } catch (err) {
    if (err.isOperational) throw err;
    logger.warn("Could not claim a payment welcome email.");
    throw unavailable();
  }
  const { row, address, guestName } = claimed;
  if (!address) return summary(row);
  let sentAt = null;
  try {
    await require("./emailService").sendEmail(welcomeEmail(address, row, guestName));
    sentAt = new Date();
  } catch {
    // Only fixed status labels. Provider errors may contain recipient or URL.
    logger.warn("Payment welcome email was not confirmed by the provider.");
  }
  try {
    const [updated] = await db(TABLE)
      .where({ payment_id: paymentId, attempt_id: row.attempt_id })
      .update({ status: sentAt ? "sent" : "failed", sent_at: sentAt, attempt_id: null })
      .returning("*");
    return summary(updated || row);
  } catch {
    // The lease expires; a retry uses the same provider idempotency key while
    // the original invitation is valid. No claim of delivery on ambiguity.
    logger.warn("Could not record payment welcome email status.");
    return summary(row);
  }
}

function validPassword(password, confirmPassword) {
  // Match the current minimum/number rule and reject bcrypt truncation.
  return typeof password === "string" && typeof confirmPassword === "string" &&
    password.length >= 8 && Buffer.byteLength(password, "utf8") <= 72 &&
    /\d/.test(password) && password === confirmPassword;
}

async function complete(token, password, confirmPassword) {
  if (typeof token !== "string" || !TOKEN_FORMAT.test(token)) throw ApiError.badRequest(INVALID_LINK);
  if (!validPassword(password, confirmPassword)) {
    throw ApiError.badRequest("Passwords must match, contain a number, and be between 8 characters and 72 bytes.");
  }
  try {
    const digest = sha256(token);
    const candidate = await db(TABLE)
      .where({ token_hash: digest, kind: "setup" })
      .whereNull("consumed_at")
      .where("expires_at", ">", db.fn.now())
      .first();
    if (!candidate) throw ApiError.badRequest(INVALID_LINK);
    const hash = await bcrypt.hash(password, 10);
    await db.transaction(async (trx) => {
      // Coordinate with other password writers by locking the user first.
      const user = await trx("users").where({ id: candidate.user_id }).forUpdate().first();
      const row = await trx(TABLE).where({ payment_id: candidate.payment_id, token_hash: digest }).forUpdate().first();
      const payment = await paymentModel.findById(candidate.payment_id, trx);
      if (!row || !eligibleAddress(payment, user) || !setupAccountIsCurrent(row, user)) {
        throw ApiError.badRequest(INVALID_LINK);
      }
      const claimed = await trx(TABLE).where({ payment_id: row.payment_id, token_hash: digest })
        .whereNull("consumed_at")
        .where("expires_at", ">", db.raw("clock_timestamp()"))
        .update({ consumed_at: db.fn.now(), nonce: null, token_hash: null });
      if (!claimed) throw ApiError.badRequest(INVALID_LINK);
      const updated = await userModel.completeTemporaryPasswordChange(user.id, hash, undefined, trx);
      if (!updated) throw ApiError.badRequest(INVALID_LINK);
      await resetAuthorizations.consumeAllForUser(user.id, trx);
      await require("./otpService").invalidatePasswordResetOtps(user.email, trx);
    });
    await pdfActivityService.recordFirstPasswordSet(candidate.user_id, { viaWelcomeLink: true });
  } catch (err) {
    if (err.isOperational) throw err;
    logger.warn("Could not complete payment password setup.");
    throw unavailable();
  }
}

module.exports = { enqueue, summary, deliveryByPayment, deliver, complete };
