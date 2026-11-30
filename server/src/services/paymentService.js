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

function hasSubmittedProof(row) {
  if (!row || !row.submitted_at) return false;
  if (row.proof_bytes && row.proof_bytes.length) return true;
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
    hasScreenshot: !!(row.proof_bytes || row.proof_size_bytes),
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

// Linear-time structural check. A backtracking-prone pattern over untrusted
// input is avoided deliberately (CodeQL: polynomial regular expression).
function isPlausibleEmail(value) {
  if (typeof value !== "string" || value.length < 3 || value.length > 254) return false;
  if (/\s/.test(value)) return false;
  const at = value.indexOf("@");
  if (at <= 0 || value.indexOf("@", at + 1) !== -1) return false;
  const labels = value.slice(at + 1).split(".");
  return labels.length >= 2 && labels.every(function (label) {
    return label.length > 0;
  });
}

function guestIdentity(input) {
  const email = String(input.email || "").trim().toLowerCase();
  const name = String(input.name || "").trim();
  if (!isPlausibleEmail(email)) throw ApiError.badRequest("A valid student email address is required.");
  if (name.length < 2 || name.length > 120) throw ApiError.badRequest("Your name must be between 2 and 120 characters.");
  return { guest_email: email, guest_name: name };
}

function guestCheckoutToken(reference, driveId) {
  return crypto.createHmac("sha256", env.jwtSecret)
    .update(JSON.stringify(["studykarle-guest-checkout-v1", reference, driveId]))
    .digest();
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
  const driveId = String(input.driveId || "").trim();
  if (!driveId || !(await driveNodeModel.findFileById(driveId))) throw ApiError.badRequest("Choose a valid resource before checkout.");
  const reference = await uniqueReference();
  return checkoutPayload(cfg, reference, {
    guest: true,
    checkoutToken: guestCheckoutToken(reference, driveId).toString("base64url"),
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
  const driveId = String(input.driveId || "").trim();
  const token = input.checkoutToken;
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token) ||
      !crypto.timingSafeEqual(Buffer.from(token, "base64url"), guestCheckoutToken(ref, driveId))) {
    throw ApiError.badRequest("Payment details could not be verified. Open the file again to start checkout.");
  }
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
    if (!payment) throw ApiError.conflict("This payment can no longer accept proof.");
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
  const latest = await paymentRequestModel.findLatestByUser(user.id);
  if (!latest || latest.status === "approved") {
    throw ApiError.badRequest("Start checkout before submitting payment proof.");
  }
  if (latest.status === "approved") {
    throw ApiError.conflict("This payment has already been approved.");
  }

  const check = validatePaymentProof(file);
  if (!check.ok) {
    throw ApiError.badRequest(check.error);
  }

  const cleanUtr = utr ? String(utr).trim().slice(0, 64) : null;
  const updated = await paymentRequestModel.update(latest.id, {
    status: "pending",
    utr: cleanUtr || latest.utr || null,
    proof_bytes: file.buffer,
    proof_mime_type: check.mimeType,
    proof_filename: check.originalName,
    proof_size_bytes: check.size,
    submitted_at: new Date(),
  });

  return toStudentPaymentView(updated);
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
    hasScreenshot: !!(row.proof_bytes || row.proof_size_bytes),
    proofMimeType: row.proof_mime_type,
    requestedDriveId: row.requested_drive_id || null,
    provisioningStatus: row.provisioning_status || "not_required",
    provisionedAt: row.provisioned_at || null,
    credentialsSentAt: row.credentials_sent_at || null,
    canReissueCredentials: row.status === "approved" && !!row.guest_email && !!row.must_change_password,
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
  const row = await paymentRequestModel.findById(id);
  if (!row || !row.proof_bytes) {
    throw ApiError.notFound("Payment screenshot not found");
  }
  return {
    bytes: row.proof_bytes,
    mimeType: row.proof_mime_type || "image/jpeg",
    filename: row.proof_filename || "payment-proof",
  };
}

async function approve(adminUser, id) {
  const cfg = requireAvailableConfig();
    const result = await db.transaction(async function (trx) {
    const row = await trx("payment_requests").where({ id }).forUpdate().first();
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

    let userId = row.user_id;
    let temporaryPassword = null;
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

    return { payment: updated, entitlement: entitlement, newlyApproved: true, temporaryPassword: temporaryPassword };
  });

  return { payment: result.payment, entitlement: result.entitlement, temporaryPassword: result.temporaryPassword || null };
}

async function reject(adminUser, id, note) {
  return db.transaction(async function (trx) {
  const row = await trx("payment_requests").where({ id }).forUpdate().first();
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
    const payment = await trx("payment_requests").where({ id }).forUpdate().first();
    if (!payment) throw ApiError.notFound("Payment not found.");
    if (payment.status !== "approved" || !payment.guest_email || !payment.user_id) {
      throw ApiError.conflict("This payment does not have a temporary student account.");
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
    const payment = await trx("payment_requests").where({ id }).forUpdate().first();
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
  submitGuestProof,
  toStudentPaymentView,
};
