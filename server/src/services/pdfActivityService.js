// Facade over pdf_activity for the user actions StudyKarle surfaces in
// Admin → Overview → Recent Activity: PDF open / download / share, and
// successful logins, password reset requests and first password setup.
//
// Every record call is guaranteed never to reject: activity tracking is a
// secondary concern and must never break the core auth or PDF flows.
// Callers may fire-and-forget or await; either way a DB failure only
// yields `false` (not recorded), never an exception.

const pdfActivityModel = require("../models/pdfActivityModel");

function safeRecord(promise) {
  return promise.catch(function () {
    return false;
  });
}

module.exports = {
  // One meaningful open per user/PDF inside this window. Handles React
  // re-renders, remounts, and pdf.js Range requests while still letting a
  // genuine re-open after the window record a new event.
  recordOpen(userId, resourceType, pdfId, pdfName) {
    return safeRecord(
      pdfActivityModel.record({
        userId: userId,
        resourceType: resourceType,
        pdfId: pdfId,
        pdfName: pdfName,
        activityType: "pdf_opened",
        dedupWindowMinutes: pdfActivityModel.DEFAULT_OPEN_DEDUP_WINDOW_MINUTES,
      })
    );
  },

  recordDownload(userId, resourceType, pdfId, pdfName) {
    return safeRecord(
      pdfActivityModel.record({
        userId: userId,
        resourceType: resourceType,
        pdfId: pdfId,
        pdfName: pdfName,
        activityType: "pdf_downloaded",
      })
    );
  },

  recordShare(userId, resourceType, pdfId, pdfName) {
    return safeRecord(
      pdfActivityModel.record({
        userId: userId,
        resourceType: resourceType,
        pdfId: pdfId,
        pdfName: pdfName,
        activityType: "pdf_shared",
      })
    );
  },

  // One successful login per user inside this window. Collapses double
  // submits / retries without treating GET /me session restore as a login
  // (callers only invoke this after a real credential or Google ticket
  // exchange succeeds).
  recordLogin(userId) {
    return safeRecord(
      pdfActivityModel.record({
        userId: userId,
        activityType: "user_login",
      })
    );
  },

  // The account is the target, not a verified actor. Never store the input
  // email, code, reset credentials, or request metadata in Recent Activity.
  recordPasswordResetRequest(userId) {
    return safeRecord(
      pdfActivityModel.record({ userId, activityType: "password_reset_requested" })
    );
  },

  // Only the winning transition out of mandatory setup calls this, after
  // commit. A fallback must not be credited to a welcome email.
  recordFirstPasswordSet(userId, { viaWelcomeLink = false } = {}) {
    return safeRecord(
      pdfActivityModel.record({
        userId,
        activityType: viaWelcomeLink ? "welcome_password_set" : "first_password_set",
      })
    );
  },

  recent(limit) {
    return pdfActivityModel.recent(limit);
  },

  clear() {
    return pdfActivityModel.clear();
  },
};
