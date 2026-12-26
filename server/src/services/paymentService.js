const crypto = require("crypto");
const db = require("../config/db");
const paymentRequestModel = require("../models/paymentRequestModel");
const semesterAccessModel = require("../models/semesterAccessModel");
const accessEntitlementService = require("./accessEntitlementService");
const paymentConfig = require("../config/paymentConfig");
const { validatePaymentProof } = require("./paymentProofService");
const ApiError = require("../utils/ApiError");
const logger = require("../utils/logger");
const userModel = require("../models/userModel");
const bcrypt = require("bcryptjs");
const env = require("../config/env");
const adminActivity = require("../models/adminActivityModel");
const driveNodeModel = require("../models/driveNodeModel");
const driveResourceIdModel = require("../models/driveResourceIdModel");
const paymentWelcome = require("./paymentWelcomeService");
const { isPlausibleEmail, hasKnownPaymentEmailTypo } = require("../utils/paymentEmail");

function hasSubmittedProof(row) {
  if (!row || !row.submitted_at) return false;
  if (row.proof_bytes?.length || Number(row.proof_byte_length) > 0) return true;
  return Number(row.proof_size_bytes) > 0;
}

async function qrDataUrl(upiUri) {
  try {
    const QRCode = require("qrcode");
    return await QRCode.toDataURL(upiUri, { margin: 1, width: 280, errorCorrectionLevel: "M" });
  } catch (err) {
    logger.error("Failed to generate UPI QR code", err);
    return null;
  }
}

function randomReference() {
  return "SK-" + crypto.randomBytes(8).toString("hex").toUpperCase();
}

async function uniqueReference() {
  for (let i = 0; i < 8; i++) {
    const ref = randomReference();
    const existing = await paymentRequestModel.findByReference(ref);
    if (!existing) return ref;
  }
  throw ApiError.conflict("Could not generate a payment reference. Please try again.");
}

function toStudentPaymentView(row) {
  if (!row) return null;
  return {
    id: row.id,
    paymentReference: row.payment_reference,
    amountRupees: row.amount_rupees,
    currency: row.currency || "INR",
    status: row.status,
    utr: row.utr || null,
    submittedAt: row.submitted_at,
    reviewedAt: row.reviewed_at,
    createdAt: row.created_at,
    hasScreenshot: !!(row.proof_bytes_present || row.proof_bytes || row.proof_size_bytes),
  };
}

function requireAvailableConfig() {
  const cfg = paymentConfig.getPaymentConfig();
  if (!cfg.available) {
    throw new ApiError(503, cfg.unavailableReason || "Checkout is temporarily unavailable.");
  }
  return cfg;
}

function alreadyActivePayload(cfg, state) {
  return {
    alreadyActive: true,
    hasAccess: true,
    persisted: true,
    status: "approved",
    endsAt: state.endsAt,
    amountRupees: cfg.amountRupees,
    paymentReference: state.payment ? state.payment.payment_reference : null,
  };
}

async function checkoutPayload(cfg, reference, extras) {
  const upiUri = paymentConfig.buildUpiUri(cfg, reference);
  return Object.assign(
    {
      reused: false,
      hasAccess: false,
      persisted: false,
      status: "unpaid",
      amountRupees: cfg.amountRupees,
      amountFormatted: cfg.amountFormatted,
      currency: cfg.currency,
      upiId: cfg.upiId,
      payeeName: cfg.payeeName,
      paymentReference: reference,
      accessEndsAt: cfg.accessEndsAt,
      upiUri: upiUri,
      qrDataUrl: await qrDataUrl(upiUri),
      supportUrl: cfg.supportUrl,
      submitted: false,
    },
    extras || {}
  );
}

function sanitizeReference(value) {
  const ref = String(value || "").trim().toUpperCase();
  if (!/^SK-[A-Z0-9]{4,16}$/.test(ref)) return null;
  return ref;
}

async function pendingCheckoutPayload(cfg, payment) {
  return checkoutPayload(cfg, payment.payment_reference, {
    reused: true,
    persisted: true,
    status: "pending",
    submitted: !!(payment.submitted_at || payment.proof_size_bytes),
  });
}

async function previewCheckout(user) {
  const cfg = requireAvailableConfig();
  const state = await accessEntitlementService.getEntitlementState(user.id);
  if (state.hasAccess) {
    return alreadyActivePayload(cfg, state);
  }
  if (state.payment && state.payment.status === "pending") {
    return pendingCheckoutPayload(cfg, state.payment);
  }
  const reference = await uniqueReference();
  return checkoutPayload(cfg, reference, {
    reused: false,
    persisted: false,
    status: "unpaid",
    submitted: false,
  });
}

function guestIdentity(input) {
  const email = String(input.email || "").trim().toLowerCase();
  const name = String(input.name || "").trim();
  if (!isPlausibleEmail(email)) throw ApiError.badRequest("A valid student email address is required.");
  if (hasKnownPaymentEmailTypo(email)) {
    throw ApiError.badRequest("Check your email domain: did you mean gmail.com instead of gmail.cm?");
  }
  if (name.length < 2 || name.length > 120) throw ApiError.badRequest("Your name must be between 2 and 120 characters.");
  return { guest_email: email, guest_name: name };
}

// Checkout token v2: base64url(JSON payload) "." base64url(HMAC-SHA256). The
// HMAC uses CHECKOUT_SIGNING_SECRET, which is independent of JWT_SECRET, so a
// leaked session secret cannot mint checkout tokens and vice versa. The payload
// binds the payment reference, the resource and an expiry. Expiry is checked on
// submission; refresh reissues a token for the same reference only.
const CHECKOUT_TOKEN_DOMAIN = "studykarle-checkout-v3.";
const LEGACY_CHECKOUT_TOKEN_DOMAIN = "studykarle-checkout-v2.";
const APPLICATION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const CHECKOUT_REFRESH_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

function signCheckoutPayload(payloadJson, version = 3) {
  return crypto.createHmac("sha256", env.checkoutSigningSecret)
    .update((version === 2 ? LEGACY_CHECKOUT_TOKEN_DOMAIN : CHECKOUT_TOKEN_DOMAIN) + payloadJson)
    .digest();
}

// `issuedAt` keeps the original issue time across refreshes, so the refresh
// window (CHECKOUT_REFRESH_MAX_AGE_MS) is measured from the first checkout and
// cannot be extended indefinitely by refreshing.
function issueCheckoutToken(reference, driveId, now = Date.now(), issuedAt = now) {
  const ttlMs = env.guestPayment.tokenTtlMinutes * 60 * 1000;
  if (typeof driveId !== "string" || !APPLICATION_ID.test(driveId)) throw new TypeError("Invalid application resource identity");
  const payloadJson = JSON.stringify({ v: 3, ref: reference, resource: driveId, iat: issuedAt, exp: now + ttlMs });
  const body = Buffer.from(payloadJson, "utf8").toString("base64url");
  return {
    token: body + "." + signCheckoutPayload(payloadJson).toString("base64url"),
    expiresAt: new Date(now + ttlMs),
    issuedAt: now,
  };
}

// Returns { ok: true, payload } or { ok: false, reason }. Reasons are
// "malformed", "signature", "mismatch", "expired" or "too_old" (refresh only).
function verifyCheckoutToken(token, reference, driveId, options = {}) {
  if (typeof token !== "string" || token.length > 1024) return { ok: false, reason: "malformed" };
  const parts = token.split(".");
  if (parts.length !== 2 || !/^[A-Za-z0-9_-]+$/.test(parts[0]) || !/^[A-Za-z0-9_-]{43}$/.test(parts[1])) {
    return { ok: false, reason: "malformed" };
  }
  const bodyBytes = Buffer.from(parts[0], "base64url");
  if (bodyBytes.toString("base64url") !== parts[0]) return { ok: false, reason: "malformed" };
  const payloadJson = bodyBytes.toString("utf8");
  let payload;
  try {
    payload = JSON.parse(payloadJson);
  } catch (err) {
    return { ok: false, reason: "malformed" };
  }
  if (!payload || (payload.v !== 2 && payload.v !== 3)) return { ok: false, reason: "malformed" };
  const expected = signCheckoutPayload(payloadJson, payload.v);
  const given = Buffer.from(parts[1], "base64url");
  if (given.toString("base64url") !== parts[1] || given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) {
    return { ok: false, reason: "signature" };
  }
  // Only an authentic, time-bounded v2 capability may designate a historical
  // storage reference. Ordinary checkout cannot resolve a raw identifier.
  const boundId = payload.v === 2 ? payload.drv : payload.resource;
  if (payload.ref !== reference || boundId !== driveId ||
      typeof boundId !== "string" || (payload.v === 3 && !APPLICATION_ID.test(boundId))) {
    return { ok: false, reason: "mismatch" };
  }
  const now = options.now || Date.now();
  if (!Number.isFinite(payload.iat) || !Number.isFinite(payload.exp) || payload.iat > now || payload.exp < payload.iat || now - payload.iat > CHECKOUT_REFRESH_MAX_AGE_MS) {
    return { ok: false, reason: "too_old" };
  }
  if (options.forRefresh) {
    if (!Number.isFinite(payload.iat) || now - payload.iat > CHECKOUT_REFRESH_MAX_AGE_MS) {
      return { ok: false, reason: "too_old" };
    }
    return { ok: true, payload };
  }
  if (!Number.isFinite(payload.exp) || now >= payload.exp) return { ok: false, reason: "expired" };
  return { ok: true, payload };
}

async function resolveCheckoutResource(resourceId, verified = null) {
  let storageId, applicationId;
  if (verified?.payload.v === 2) {
    storageId = verified.payload.drv;
    applicationId = (await driveResourceIdModel.publicIds([storageId])).get(storageId);
  } else {
    applicationId = resourceId;
    storageId = await driveResourceIdModel.storageIdFor(applicationId);
  }
  if (!storageId || !applicationId || !(await driveNodeModel.findFileById(storageId))) {
    throw ApiError.badRequest("Choose a valid resource before checkout.");
  }
  return { storageId, applicationId };
}

function checkoutTokenError(reason) {
  if (reason === "expired") {
    const err = new ApiError(410, "Your checkout session has expired. Refresh the page to continue; your payment reference is unchanged.");
    err.code = "CHECKOUT_TOKEN_EXPIRED";
    return err;
  }
  if (reason === "too_old") {
    return ApiError.badRequest("This checkout session can no longer be refreshed. Open the file again to start checkout.");
  }
  return ApiError.badRequest("Payment details could not be verified. Open the file again to start checkout.");
}

// Only a verified checkout token for this reference and resource may receive
// this acknowledgement. Do not expose a recipient or review/payment status.
function consumedGuestCheckout(row, driveId) {
  if (row?.submitted_at && row.requested_drive_id === driveId) {
    const err = ApiError.conflict("Proof already received. Do not pay again. Use this reference if you contact support.");
    err.code = "CHECKOUT_ALREADY_SUBMITTED";
    return err;
  }
  return ApiError.conflict("This reference cannot accept another submission. Do not pay again; use the same reference to contact support.");
}

function guestPayment(cfg, reference, driveId) {
  return {
    payment_reference: reference,
    amount_rupees: cfg.amountRupees,
    currency: cfg.currency,
    upi_id: cfg.upiId,
    payee_name: cfg.payeeName,
    status: "pending",
    requested_drive_id: driveId,
    provisioning_status: "pending",
  };
}

// Guest checkout is stateless until proof is submitted: the quote returns a signed
// token bound to (reference, resource) and writes no payment row. The earlier
// body-email branch was removed; no client or production consumer depended on it.
async function guestCheckout(input = {}) {
  const cfg = requireAvailableConfig();
  if (input.email != null || input.name != null) {
    throw ApiError.badRequest("Contact details are collected after the payment details are shown. Reload the page and try again.");
  }
  const resource = typeof input.driveId === "string" ? input.driveId.trim() : "";
  const { applicationId } = await resolveCheckoutResource(resource);
  const reference = await uniqueReference();
  const issued = issueCheckoutToken(reference, applicationId);
  return checkoutPayload(cfg, reference, {
    guest: true,
    resourceId: applicationId,
    checkoutToken: issued.token,
    checkoutTokenExpiresAt: issued.expiresAt,
  });
}

// Reissues a checkout token for an unsubmitted payment reference. The reference
// is kept; only the signed expiry changes. A reference that already has a
// payment row (proof submitted) is never refreshed, so a consumed reference
// cannot be reused.
async function refreshGuestCheckout(input = {}) {
  const cfg = requireAvailableConfig();
  const ref = sanitizeReference(input.reference);
  if (!ref) throw ApiError.badRequest("A valid payment reference is required.");
  const resource = typeof input.driveId === "string" ? input.driveId.trim() : "";
  const verified = verifyCheckoutToken(input.checkoutToken, ref, resource, { forRefresh: true });
  if (!verified.ok) throw checkoutTokenError(verified.reason);
  const { storageId: driveId, applicationId } = await resolveCheckoutResource(resource, verified);
  const existing = await paymentRequestModel.findByReference(ref);
  if (existing) {
    throw consumedGuestCheckout(existing, driveId);
  }
  const issued = issueCheckoutToken(ref, applicationId, Date.now(), verified.payload.iat);
  return checkoutPayload(cfg, ref, {
    guest: true,
    refreshed: true,
    resourceId: applicationId,
    checkoutToken: issued.token,
    checkoutTokenExpiresAt: issued.expiresAt,
  });
}

const GUEST_EMAIL_WINDOW_MS = 24 * 60 * 60 * 1000;

// UPI transaction references are alphanumeric. Format is checked here; the value
// is not verified against the bank, so administrators still review the screenshot.
function normalizeUtr(value) {
  if (value == null || value === "") return null;
  const utr = String(value).trim().toUpperCase();
  if (!/^[A-Z0-9]{6,35}$/.test(utr)) {
    throw ApiError.badRequest("Enter the UPI transaction reference using 6 to 35 letters or digits.");
  }
  return utr;
}

async function submitGuestProof(reference, file, input = {}) {
  const ref = sanitizeReference(reference);
  if (!ref) throw ApiError.badRequest("A valid payment reference is required.");
  const resource = typeof input.driveId === "string" ? input.driveId.trim() : "";
  const verified = verifyCheckoutToken(input.checkoutToken, ref, resource);
  if (!verified.ok) throw checkoutTokenError(verified.reason);
  const { storageId: driveId } = await resolveCheckoutResource(resource, verified);
  const identity = guestIdentity(input);
  const utr = normalizeUtr(input.utr);
  const check = validatePaymentProof(file);
  if (!check.ok) throw ApiError.badRequest(check.error);
  const cfg = requireAvailableConfig();
  const proof = {
    proof_bytes: file.buffer,
    proof_mime_type: check.mimeType,
    proof_filename: check.originalName,
    proof_size_bytes: check.size,
    submitted_at: new Date(),
  };
  const limits = env.guestPayment;

  return db.transaction(async (trx) => {
    // A reference accepts proof once. Serialize per reference so two racing
    // submissions cannot both insert, then check for an existing row.
    await trx.raw("SELECT pg_advisory_xact_lock(hashtext(?))", ["payment-ref:" + ref]);
    const consumed = await trx("payment_requests").where({ payment_reference: ref }).first("submitted_at", "requested_drive_id");
    if (consumed) {
      throw consumedGuestCheckout(consumed, driveId);
    }
    // Serialize per email so concurrent submissions cannot both pass the caps.
    await trx.raw("SELECT pg_advisory_xact_lock(hashtext(?))", ["guest-email:" + identity.guest_email]);
    const [recent] = await trx("payment_requests")
      .where({ guest_email: identity.guest_email })
      .whereNotNull("submitted_at")
      .andWhere("submitted_at", ">=", new Date(Date.now() - GUEST_EMAIL_WINDOW_MS))
      .count("id as n");
    if (Number(recent.n) >= limits.dailySubmissionsPerEmail) {
      throw new ApiError(429, "Too many payment submissions for this email today. Try again tomorrow.");
    }
    const [pending] = await trx("payment_requests")
      .where({ guest_email: identity.guest_email, status: "pending" })
      .whereNotNull("submitted_at")
      .count("id as n");
    if (Number(pending.n) >= limits.maxPendingPerEmail) {
      throw ApiError.conflict("An earlier payment for this email is still awaiting review.");
    }
    if (utr) {
      await trx.raw("SELECT pg_advisory_xact_lock(hashtext(?))", ["utr:" + utr]);
      const duplicate = await trx("payment_requests").where({ utr }).whereNot({ status: "rejected" }).first("id");
      if (duplicate) {
        throw ApiError.conflict("This transaction reference has already been submitted. Contact StudyKarle support if you believe this is an error.");
      }
    }
    const [payment] = await trx("payment_requests")
      .insert({ ...guestPayment(cfg, ref, driveId), ...identity, ...proof, utr })
      .onConflict("payment_reference").ignore().returning("payment_reference");
    if (!payment) throw consumedGuestCheckout(null, driveId);
    return { paymentReference: payment.payment_reference, status: "pending" };
  });
}

async function checkout(user, requestedReference) {
  const cfg = requireAvailableConfig();
  const state = await accessEntitlementService.getEntitlementState(user.id);
  if (state.hasAccess) {
    return alreadyActivePayload(cfg, state);
  }

  if (state.payment && state.payment.status === "pending") {
    return pendingCheckoutPayload(cfg, state.payment);
  }

  let reference = sanitizeReference(requestedReference);
  if (reference) {
    const existing = await paymentRequestModel.findByReference(reference);
    if (existing) reference = null;
  }
  if (!reference) {
    reference = await uniqueReference();
  }

  await paymentRequestModel.create({
    user_id: user.id,
    payment_reference: reference,
    amount_rupees: cfg.amountRupees,
    currency: cfg.currency,
    upi_id: cfg.upiId,
    payee_name: cfg.payeeName,
    status: "pending",
  });

  return checkoutPayload(cfg, reference, {
    reused: false,
    persisted: true,
    status: "pending",
    submitted: false,
  });
}

async function submitProof(user, file, utr) {
  const check = validatePaymentProof(file);
  if (!check.ok) {
    throw ApiError.badRequest(check.error);
  }
  const cleanUtr = normalizeUtr(utr);

  return db.transaction(async (trx) => {
    // Lock the student's latest payment row so a concurrent approval or a second
    // proof submission cannot interleave with this update.
    const latest = await trx("payment_requests").where({ user_id: user.id }).orderBy("id", "desc").forUpdate().first("id", "status", "utr");
    if (!latest) {
      throw ApiError.badRequest("Start checkout before submitting payment proof.");
    }
    if (latest.status === "approved") {
      throw ApiError.conflict("This payment has already been approved.");
    }

    const effectiveUtr = cleanUtr || latest.utr || null;
    if (effectiveUtr) {
      // Same duplicate rule as guest submissions: one live (non-rejected) payment per UTR.
      await trx.raw("SELECT pg_advisory_xact_lock(hashtext(?))", ["utr:" + effectiveUtr]);
      const duplicate = await trx("payment_requests")
        .where({ utr: effectiveUtr })
        .whereNot({ status: "rejected" })
        .whereNot({ id: latest.id })
        .first("id");
      if (duplicate) {
        throw ApiError.conflict("This transaction reference has already been submitted. Contact StudyKarle support if you believe this is an error.");
      }
    }

    const updated = await paymentRequestModel.update(
      latest.id,
      {
        status: "pending",
        utr: effectiveUtr,
        proof_bytes: file.buffer,
        proof_mime_type: check.mimeType,
        proof_filename: check.originalName,
        proof_size_bytes: check.size,
        submitted_at: new Date(),
      },
      trx
    );

    return toStudentPaymentView(updated);
  });
}

async function listMine(user) {
  const rows = await paymentRequestModel.findByUser(user.id);
  const access = await accessEntitlementService.getEntitlementState(user.id);
  return {
    hasAccess: access.hasAccess,
    status: access.status,
    endsAt: access.endsAt,
    payments: (rows || []).map(toStudentPaymentView),
  };
}

async function getMineById(user, id) {
  const row = await paymentRequestModel.findById(id);
  if (!row || row.user_id !== user.id) {
    throw ApiError.notFound("Payment not found");
  }
  return toStudentPaymentView(row);
}

function toAdminPaymentView(row) {
  return {
    id: row.id,
    paymentReference: row.payment_reference,
    amountRupees: row.amount_rupees,
    currency: row.currency || "INR",
    status: row.status,
    utr: row.utr || null,
    studentId: row.user_id,
    studentName: row.student_name || row.guest_name || null,
    studentEmail: row.student_email || row.guest_email || null,
    submittedAt: row.submitted_at,
    createdAt: row.created_at,
    reviewedAt: row.reviewed_at,
    reviewedBy: row.reviewed_by,
    reviewNote: row.review_note,
    hasScreenshot: !!(row.proof_bytes_present || row.proof_bytes || row.proof_size_bytes),
    proofMimeType: row.proof_mime_type,
    provisioningStatus: row.provisioning_status || "not_required",
    provisionedAt: row.provisioned_at || null,
    credentialsSentAt: row.credentials_sent_at || null,
    welcomeEmail: row.welcome_status ? paymentWelcome.summary({
      kind: row.welcome_kind,
      status: row.welcome_status,
      sent_at: row.welcome_sent_at,
      expires_at: row.welcome_expires_at,
      last_attempt_at: row.welcome_last_attempt_at,
      consumed_at: row.welcome_consumed_at,
    }) : null,
    canReissueCredentials: row.status === "approved" && !!row.guest_email && !!row.must_change_password && row.welcome_kind !== "setup",
  };
}

async function adminList(filters) {
  const rows = await paymentRequestModel.list(filters || {});
  return { payments: (rows || []).map(toAdminPaymentView) };
}

async function adminGet(id) {
  const rows = await paymentRequestModel.list({ id });
  const row = (rows || []).find(function (item) {
    return Number(item.id) === Number(id);
  });
  if (!row) {
    const fallback = await paymentRequestModel.findById(id);
    if (!fallback) throw ApiError.notFound("Payment not found");
    return toAdminPaymentView(fallback);
  }
  return toAdminPaymentView(row);
}

async function adminScreenshot(id) {
  const row = await paymentRequestModel.findProofById(id);
  if (!row || !row.proof_bytes) {
    throw ApiError.notFound("Payment screenshot not found");
  }
  return {
    bytes: row.proof_bytes,
    mimeType: row.proof_mime_type || "image/jpeg",
    filename: row.proof_filename || "payment-proof",
  };
}

async function approve(adminUser, id, confirmation = {}) {
  if (adminUser?.role !== "admin") throw ApiError.forbidden("Administrator required.");
  const cfg = requireAvailableConfig();
  const result = await db.transaction(async function (trx) {
    const row = await trx("payment_requests").where({ id }).forUpdate().first(
      "id", "user_id", "status", "guest_email", "guest_name", "utr", "amount_rupees",
      "currency", "reviewed_at", "reviewed_by", "submitted_at", "proof_size_bytes",
      trx.raw("CASE WHEN proof_size_bytes > 0 THEN 0 ELSE octet_length(proof_bytes) END AS proof_byte_length")
    );
    if (!row) throw ApiError.notFound("Payment not found");
    if (row.status === "approved") {
      const existing = await semesterAccessModel.findByUserId(row.user_id, trx);
      return { payment: row, entitlement: existing, newlyApproved: false };
    }
    if (row.status !== "pending") {
      throw ApiError.badRequest("Only pending payments can be approved.");
    }
    if (!hasSubmittedProof(row)) {
      throw ApiError.badRequest("Payment screenshot is required before approval.");
    }
    if (confirmation?.bankCreditConfirmed !== true || Number(row.amount_rupees) !== 9 || row.currency !== "INR") {
      throw ApiError.badRequest("Verify the settled ₹9 credit in your bank account before approving.");
    }
    if (row.utr) {
      // Like proof submission, lock the request first, then its stored reference.
      // Approval must never create a reference or overwrite the student's evidence.
      await trx.raw("SELECT pg_advisory_xact_lock(hashtext(?))", ["utr:" + row.utr]);
      const reused = await trx("payment_requests").where({ utr: row.utr })
        .whereNot({ status: "rejected" }).whereNot({ id: row.id }).first("id");
      if (reused) throw ApiError.conflict("This transaction reference is already used by another payment. Leave this payment pending.");
    }

    let userId = row.user_id;
    let temporaryPassword = null;
    let newAccount = false;
    if (!userId && row.guest_email) {
      await trx.raw("SELECT pg_advisory_xact_lock(hashtext(?))", ["payment-email:" + row.guest_email.toLowerCase()]);
      const existing = await userModel.findByEmail(row.guest_email, trx);
      if (existing && existing.role !== "student") throw ApiError.badRequest("Payment email belongs to a non-student account.");
      if (existing) userId = existing.id;
      else {
        temporaryPassword = crypto.randomBytes(18).toString("base64url");
        const hash = await bcrypt.hash(temporaryPassword, 10);
        const user = await userModel.create({ name: row.guest_name, email: row.guest_email, passwordHash: hash, role: "student" }, trx);
        await userModel.setTemporaryPassword(user.id, hash, new Date(Date.now() + env.temporaryPasswordExpiryDays * 86400000), trx);
        userId = user.id;
        newAccount = true;
      }
    }
    if (!userId) throw ApiError.badRequest("Payment request is missing a student account.");
    const student = await userModel.findById(userId, trx);
    if (!student || student.role !== "student") throw ApiError.badRequest("Payment must belong to a student account.");
    const updated = await paymentRequestModel.update(
      id,
      {
        status: "approved",
        reviewed_at: new Date(),
        reviewed_by: adminUser.id,
        user_id: userId,
        provisioning_status: "provisioned",
        provisioned_at: new Date(),
      },
      trx
    );

    const entitlement = await semesterAccessModel.upsertForUser(
      userId,
      {
        payment_request_id: updated.id,
        ends_at: cfg.accessEndsAt,
        starts_at: new Date(),
      },
      trx
    );

    await adminActivity.log(adminUser.id, "payment.bank_credit_confirmed", "payment_requests", updated.id,
      { referenceSource: row.utr ? "existing_reference" : "no_reference" }, trx);
    const welcomeQueued = env.paymentWelcomeEmailEnabled &&
      await paymentWelcome.enqueue(updated, student, newAccount, trx);
    return { payment: updated, entitlement, newlyApproved: true, temporaryPassword: welcomeQueued ? null : temporaryPassword, welcomeQueued };
  });

  let welcomeEmail = null;
  if (result.welcomeQueued) {
    try {
      welcomeEmail = await paymentWelcome.deliver(result.payment.id);
    } catch {
      // The payment/account transaction already committed. Keep the approval
      // confirmed; its welcome email can be retried from the admin view.
      logger.warn("Payment approved; welcome email remains queued.");
      welcomeEmail = { status: "queued" };
    }
  }
  return { payment: result.payment, entitlement: result.entitlement, temporaryPassword: result.temporaryPassword || null, welcomeEmail };
}

async function reject(adminUser, id, note) {
  return db.transaction(async function (trx) {
  const row = await trx("payment_requests").where({ id }).forUpdate().first("status", "reviewed_at", "reviewed_by");
  if (!row) throw ApiError.notFound("Payment not found");
  if (row.status === "rejected") {
    return { payment: row };
  }
  if (row.status !== "pending") {
    throw ApiError.badRequest("Only pending payments can be rejected.");
  }
  const updated = await paymentRequestModel.update(id, {
    status: "rejected",
    reviewed_at: new Date(),
    reviewed_by: adminUser.id,
    review_note: note ? String(note).slice(0, 500) : null,
  }, trx);
  return { payment: updated };
  });
}

async function reissueCredentials(admin, id) {
  const temporaryPassword = crypto.randomBytes(18).toString("base64url");
  const hash = await bcrypt.hash(temporaryPassword, 10);

  return db.transaction(async (trx) => {
    const payment = await trx("payment_requests").where({ id }).forUpdate().first(
      "id", "status", "guest_email", "user_id", "credentials_sent_at"
    );
    if (!payment) throw ApiError.notFound("Payment not found.");
    if (payment.status !== "approved" || !payment.guest_email || !payment.user_id) {
      throw ApiError.conflict("This payment does not have a temporary student account.");
    }
    if (env.paymentWelcomeEmailEnabled && (await paymentWelcome.deliveryByPayment(id))?.kind === "setup") {
      throw ApiError.conflict("This account uses a setup link. Use the welcome email or Forgot password.");
    }
    const user = await userModel.findById(payment.user_id, trx);
    if (!user || user.role !== "student" || !user.must_change_password) {
      throw ApiError.conflict("This account no longer uses temporary credentials.");
    }
    const expiresAt = new Date(Date.now() + env.temporaryPasswordExpiryDays * 86400000);
    await userModel.setTemporaryPassword(user.id, hash, expiresAt, trx, true);
    await paymentRequestModel.update(id, { credentials_sent_at: null }, trx);
    await adminActivity.log(admin.id, "temporary_credentials_reissued", "payment_requests", payment.id, { userId: user.id }, trx);
    return { email: user.email, temporaryPassword, expiresAt };
  });
}

// Records that a temporary credential handover happened. Only the timestamp and
// account reference are stored; no password or token is read or logged here.
async function markCredentialsSent(admin, id) {
  return db.transaction(async (trx) => {
    const payment = await trx("payment_requests").where({ id }).forUpdate().first(
      "id", "status", "guest_email", "user_id", "credentials_sent_at"
    );
    if (!payment) throw ApiError.notFound("Payment not found.");
    if (payment.status !== "approved") {
      throw ApiError.conflict("Approve the payment before marking credentials as sent.");
    }
    if (!payment.guest_email || !payment.user_id) {
      throw ApiError.conflict("This payment does not have a temporary student account.");
    }
    if (payment.credentials_sent_at) {
      // Repeated requests are idempotent: keep the first timestamp, write no second audit row.
      return { payment, recorded: false };
    }
    const updated = await paymentRequestModel.update(id, { credentials_sent_at: new Date() }, trx);
    await adminActivity.log(
      admin.id,
      "temporary_credentials_marked_sent",
      "payment_requests",
      payment.id,
      { userId: payment.user_id },
      trx
    );
    return { payment: updated, recorded: true };
  });
}

module.exports = {
  isPlausibleEmail,
  previewCheckout,
  checkout,
  submitProof,
  listMine,
  getMineById,
  adminList,
  adminGet,
  adminScreenshot,
  approve,
  reject,
  markCredentialsSent,
  reissueCredentials,
  guestCheckout,
  refreshGuestCheckout,
  issueCheckoutToken,
  verifyCheckoutToken,
  submitGuestProof,
  toStudentPaymentView,
};
