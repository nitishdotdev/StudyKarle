const express = require("express");
const multer = require("multer");
const adminController = require("../controllers/adminController");
const paymentController = require("../controllers/paymentController");
const communityController = require("../controllers/communityController");
const feedbackController = require("../controllers/feedbackController");
const authenticate = require("../middleware/authenticate");
const authorize = require("../middleware/authorize");
const validate = require("../middleware/validate");
const {
  createNoteValidator,
  bulkUploadValidator,
  updateNoteValidator,
  idParamValidator,
} = require("../validators/noteValidators");
const {
  createSubjectValidator,
  updateSubjectValidator,
} = require("../validators/subjectValidators");
const constants = require("../config/constants");
const ApiError = require("../utils/ApiError");
const { MAX_BULK_FILES, uploadMetadata, uploadBudget } = require("../utils/adminUploadInput");
const { authenticatedActionLimiter, sensitiveActionLimiter, credentialDeliveryLimiter } = require("../middleware/rateLimiter");

const { createAdminUploadAdmission } = require("../middleware/adminUploadAdmission");

const router = express.Router();
const adminUploads = createAdminUploadAdmission();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fieldNestingDepth: 0, fieldArrayIndexLimit: 0, fieldNameSize: 100, fileSize: constants.MAX_UPLOAD_BYTES, files: MAX_BULK_FILES, fields: 5, fieldSize: 8192, parts: MAX_BULK_FILES + 6 },
});

function parseAdminUpload(parser) {
  return function parseNoteForm(req, res, next) {
    return parser(req, res, error => {
      if (error instanceof multer.MulterError) {
        return next(error.code === "LIMIT_FILE_SIZE"
          ? new ApiError(413, "Note PDFs must be 25 MiB or smaller.")
          : ApiError.badRequest("The note upload exceeds its form limits."));
      }
      return next(error);
    });
  };
}

router.use(authenticate, authorize("admin"), authenticatedActionLimiter);
router.use(["/payments", "/semester-access"], (req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  next();
});

router.get("/stats", adminController.stats);
router.get("/activity", adminController.activity);
router.get("/pdf-activity", adminController.pdfActivity);
router.delete("/pdf-activity", adminController.clearPdfActivity);
router.get("/view-history", adminController.viewHistory);

router.get("/drive-sync/status", adminController.driveSyncStatus);
router.post("/drive-sync", adminController.triggerDriveSync);

router.get("/notes", adminController.listNotes);
router.get("/notes/upload-operations", adminController.listUploadOperations);
router.post(
  "/notes",
  adminUploads.admit,
  parseAdminUpload(upload.single("file")),
  uploadBudget(true),
  uploadMetadata(true),
  createNoteValidator,
  validate,
  adminUploads.run(adminController.createNote)
);
router.post(
  "/notes/bulk-upload",
  adminUploads.admit,
  parseAdminUpload(upload.array("files", MAX_BULK_FILES)),
  uploadBudget(false),
  uploadMetadata(false),
  bulkUploadValidator,
  validate,
  adminUploads.run(adminController.bulkUploadNotes)
);
router.patch(
  "/notes/:id",
  updateNoteValidator,
  validate,
  adminController.updateNote
);
router.delete(
  "/notes/:id",
  idParamValidator,
  validate,
  adminController.deleteNote
);

router.get("/subjects", adminController.listSubjects);
router.post(
  "/subjects",
  createSubjectValidator,
  validate,
  adminController.createSubject
);
router.patch(
  "/subjects/:id",
  updateSubjectValidator,
  validate,
  adminController.updateSubject
);
router.delete(
  "/subjects/:id",
  idParamValidator,
  validate,
  adminController.deleteSubject
);

router.get("/users", adminController.listUsers);
router.patch(
  "/users/:id/role",
  idParamValidator,
  validate,
  adminController.updateUserRole
);
router.delete(
  "/users/:id",
  idParamValidator,
  validate,
  adminController.deleteUser
);

router.get("/semester-access", paymentController.adminAccessList);
router.patch("/semester-access/:id", paymentController.adminUpdateAccess);

router.get("/payments", paymentController.adminList);
router.get("/payments/:id", paymentController.adminGet);
router.get("/payments/:id/screenshot", paymentController.adminScreenshot);
router.post("/payments/:id/approve", paymentController.adminApprove);
router.post("/payments/:id/reject", paymentController.adminReject);
router.post("/payments/:id/reissue-credentials", sensitiveActionLimiter, credentialDeliveryLimiter, paymentController.adminReissueCredentials);
router.post("/payments/:id/welcome-email/retry", credentialDeliveryLimiter, paymentController.adminRetryWelcomeEmail);
router.post("/payments/:id/credentials-sent", credentialDeliveryLimiter, paymentController.adminMarkCredentialsSent);
router.get("/community-submissions", communityController.list);
router.patch("/community-submissions/:id", communityController.update);
router.get("/community-submissions/:id/download", communityController.download);
router.get("/feedback", feedbackController.list);
router.patch("/feedback/:id", feedbackController.update);
router.delete("/feedback/:id", feedbackController.remove);

module.exports = router;
