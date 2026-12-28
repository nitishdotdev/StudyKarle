const app = require('./src/app');
const env = require('./src/config/env');
const logger = require('./src/utils/logger');
const driveSyncService = require('./src/services/driveSyncService');
const { startCommunityRetention } = require('./src/services/communityRetentionService');


let server;
async function start() {
  if (env.isProduction) {
    const { checkRelease } = require("./src/db/releaseCheck");
    const issues = await checkRelease(require("./src/config/db"));
    if (issues.length) {
      logger.error("Release blocked: " + issues.join(", "));
      process.exit(1);
    }
  }
  server = app.listen(env.port, onListening);
}

function onListening() {
  logger.info('StudyKarle API running on port ' + env.port + ' [' + env.nodeEnv + ']');

  if (process.env.NODE_ENV === "production" && process.env.PRIVATE_THUMBNAIL_PREFLIGHT) {
    const { createThumbnailPreflight } = require('./src/services/thumbnailPreflight');
    const driveService = require('./src/services/driveService');
    const preflight = createThumbnailPreflight({ env: process.env, getDriveClient: driveService.getDriveClient });
    setImmediate(async () => {
      try {
        const verdict = await preflight();
        if (verdict) logger.info('Thumbnail Drive preflight ' + JSON.stringify(verdict));
      } catch {
        logger.warn('Thumbnail Drive preflight could not complete');
      }
    });
  }

  if (process.env.NODE_ENV === "production" && process.env.STUDYKARLE_ADMIN_OFFICE_STORAGE_CHECK) {
    const { createAdminOfficeStorageCheck } = require("./src/services/adminOfficePilot");
    const driveService = require("./src/services/driveService");
    const check = createAdminOfficeStorageCheck({ env: process.env, getDriveClient: driveService.getDriveClient });
    setImmediate(async () => {
      const verdict = await check();
      if (verdict) logger.info("Private Office storage check " + verdict.status);
    });
  }

  // Google Drive is the single source of truth: mirror it on boot and on a
  // periodic interval (when configured). Failures are logged, never fatal.
  let syncScheduler = null;
  if (env.driveSync.onStart || env.driveSync.intervalMs > 0) {
    syncScheduler = driveSyncService.startScheduledSync({
      initialDelayMs: 5000,
      intervalMs: env.driveSync.intervalMs,
    });
  }

  const stopCommunityRetention = env.google.communityReviewFolderId ? startCommunityRetention() : null;

  function shutdown() {
    if (stopCommunityRetention) stopCommunityRetention();
    if (syncScheduler && syncScheduler.stop) {
      try {
        syncScheduler.stop();
      } catch (err) {
        logger.error('Failed to stop drive sync scheduler', err);
      }
    }
  }

  function onShutdown(signal) {
    logger.info(signal + ' received, shutting down gracefully');
    shutdown();
    server.close(function () {
      process.exit(0);
    });
  }

  process.once('SIGINT', onShutdown);
  process.once('SIGTERM', onShutdown);
}

start().catch(() => {
  logger.error("Startup failed before readiness. Run npm run check:release against the intended database.");
  process.exit(1);
});

process.on('unhandledRejection', function (err) {
  logger.error('Unhandled promise rejection', err);
  if (!server) process.exit(1);
  server.close(function () {
    process.exit(1);
  });
});
