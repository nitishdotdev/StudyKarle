const db = require("../config/db");
const env = require("../config/env");
const driveService = require("./driveService");
const { reconcileReviewUploads } = require("./communityReconciliationService");
const logger = require("../utils/logger");

const BATCH_SIZE = 50;
const INTERVAL_MS = 60 * 60 * 1000;

function dueSubmissions(connection, now) {
  return connection("community_submissions")
    .whereIn("status", ["rejected", "deleted"])
    .where("delete_after", "<=", now);
}

async function cleanExpiredSubmissions({ now = new Date(), afterId = 0 } = {}) {
  const folder = env.google.communityReviewFolderId;
  const candidates = await dueSubmissions(db, now)
    .where("id", ">", afterId).orderBy("id").limit(BATCH_SIZE).select("id");
  if (!candidates.length) return { deleted: 0, deferred: 0, nextId: 0 };
  await driveService.assertPrivateReviewFolder(folder, env.google.driveFolderId);

  let deleted = 0;
  let deferred = 0;
  for (const { id } of candidates) {
    try {
      const removed = await db.transaction(async (trx) => {
        // Serialize with reviewer status changes and other cleanup workers.
        const row = await dueSubmissions(trx, now).where({ id }).forUpdate().skipLocked().first();
        if (!row) return false;
        // Keep the row on Drive errors so a later pass can retry.
        await driveService.deleteQuarantinedFile(row.drive_file_id, folder);
        await trx("community_submissions").where({ id }).del();
        return true;
      });
      if (removed) deleted++;
    } catch (_) {
      deferred++;
      logger.warn("Community retention deferred submission " + id);
    }
  }

  return { deleted, deferred, nextId: candidates.length === BATCH_SIZE ? candidates.at(-1).id : 0 };
}

function startCommunityRetention() {
  let afterId = 0;
  let stopped = false;
  let timer;

  async function run() {
    try {
      const result = await cleanExpiredSubmissions({ afterId });
      afterId = result.nextId;
      if (result.deleted) logger.info("Community retention removed " + result.deleted + " expired submissions");
      if (afterId === 0) {
        // One reconciliation pass per completed retention cycle.
        const reconciled = await reconcileReviewUploads().catch(() => null);
        if (reconciled && !reconciled.skipped && (reconciled.orphanFiles || reconciled.staleReservations)) {
          logger.info("Community reconciliation removed " + reconciled.orphanFiles + " orphaned files and " + reconciled.staleReservations + " stale reservations");
        }
      }
    } catch (_) {
      logger.warn("Community retention could not verify quarantine or query pending deletions");
    } finally {
      if (!stopped) timer = setTimeout(run, afterId ? 1000 : INTERVAL_MS).unref();
    }
  }

  timer = setTimeout(run, 10000).unref();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}

module.exports = { cleanExpiredSubmissions, startCommunityRetention };
