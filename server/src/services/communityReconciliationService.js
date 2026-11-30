const db = require("../config/db");
const env = require("../config/env");
const driveService = require("./driveService");
const logger = require("../utils/logger");

const DEFAULT_GRACE_MS = 60 * 60 * 1000;

// Removes review-folder leftovers from interrupted or compensated uploads.
// Safety rules:
//  - Only files listed inside the verified private review folder are candidates.
//    Files moved elsewhere are not listed, so they are never touched.
//  - Any file referenced by a row (any status, including approved) is kept.
//  - Files and reservations newer than the grace period are kept, so an upload
//    still in flight cannot be removed.
async function reconcileReviewUploads({ now = new Date(), graceMs = DEFAULT_GRACE_MS } = {}) {
  const folder = env.google.communityReviewFolderId;
  if (!folder) return { skipped: true, staleReservations: 0, orphanFiles: 0, deferred: 0 };

  await driveService.assertPrivateReviewFolder(folder, env.google.driveFolderId);
  const cutoff = new Date(now.getTime() - graceMs);

  const staleReservations = await db("community_submissions")
    .where({ status: "uploading" })
    .where("created_at", "<", cutoff)
    .del();

  const children = await driveService.listChildren(folder);
  const ids = children.map((file) => file.id);
  const referenced = new Set(
    ids.length
      ? (await db("community_submissions").whereIn("drive_file_id", ids).select("drive_file_id")).map((row) => row.drive_file_id)
      : []
  );

  let orphanFiles = 0;
  let deferred = 0;
  for (const file of children) {
    if (referenced.has(file.id)) continue;
    const created = file.createdTime ? new Date(file.createdTime) : null;
    if (!created || Number.isNaN(created.getTime()) || created >= cutoff) continue;
    try {
      await driveService.deleteQuarantinedFile(file.id, folder);
      orphanFiles++;
    } catch (_) {
      deferred++;
      logger.warn("Community reconciliation deferred an unreferenced review file");
    }
  }

  return { skipped: false, staleReservations, orphanFiles, deferred };
}

module.exports = { reconcileReviewUploads, DEFAULT_GRACE_MS };
