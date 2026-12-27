const savedNoteModel = require('../models/savedNoteModel');
const appResource = require('../services/applicationResourceView');
const savedFileModel = require('../models/savedFileModel');
const noteModel = require('../models/noteModel');
const driveNodeModel = require('../models/driveNodeModel');
const { authorizeMaterial } = require('../services/materialAccessService');
const materialGate = require('../services/materialGateService');
const asyncHandler = require('../middleware/asyncHandler');
const ApiResponse = require('../utils/ApiResponse');
const ApiError = require('../utils/ApiError');
const { isHeld } = require('../services/academicReviewHold');
const { hasPrivateListThumbnail } = require('../services/thumbnailService');

function applyDecision(row, decision) {
  row.protected = decision.protected;
  row.canPreview = decision.canPreview;
  row.canDownload = decision.canDownload;
  row.accessCode = decision.code || null;
}

// Use the exact ancestry snapshot from the batch. A file directly under
// the external Drive root legitimately has no mirrored ancestors. Never
// change the generic gate's fallback for unverified empty chains.
async function decorateSaved(user, notes, files) {
  const rows = files.filter(row => row.kind === 'file');
  if (!rows.length && !notes.length) return;
  const ancestors = await driveNodeModel.findAncestorsForNodes(
    rows.map(row => ({ nodeId: row.driveId, parentDriveId: row.parent_drive_id }))
  );
  const entitlement = await materialGate.resolveEntitlement(user);
  for (const note of notes) {
    applyDecision(note, await materialGate.authorizeNote(user, note, entitlement));
    delete note.year_label; // Only the decision belongs in the Saved response.
  }
  for (const row of rows) {
    const chain = ancestors.get(row.driveId);
    if (!chain) throw new Error('Missing saved file ancestry');
    const node = { ...row, drive_id: row.driveId, ancestors: chain };
    const decision = authorizeMaterial(user, node, entitlement);
    applyDecision(row, decision);
    row.hasPrivateThumbnail = hasPrivateListThumbnail(node, decision);
  }
}

module.exports = {
  list: asyncHandler(async function (req, res) {
    const [notes, files] = await Promise.all([
      savedNoteModel.findByUser(req.user.id),
      savedFileModel.findByUser(req.user.id),
    ]);
    await decorateSaved(req.user, notes, files);
    return ApiResponse.ok(res, { notes: notes, files: await appResource.savedFiles(files) });
  }),

  save: asyncHandler(async function (req, res) {
    const note = await noteModel.findRawById(req.params.noteId);
    if (!note || note.status !== 'published' || isHeld(note.drive_file_id)) {
      throw ApiError.notFound('Note not found');
    }
    await savedNoteModel.create(req.user.id, req.params.noteId);
    return ApiResponse.created(res, { saved: true });
  }),

  unsave: asyncHandler(async function (req, res) {
    await savedNoteModel.remove(req.user.id, req.params.noteId);
    return ApiResponse.ok(res, { saved: false });
  }),

  fileStatus: asyncHandler(async function (req, res) {
    const node = await driveNodeModel.findFileById(req.params.nodeId);
    if (!node) {
      throw ApiError.notFound('File not found');
    }
    const saved = await savedFileModel.exists(req.user.id, req.params.nodeId);
    return ApiResponse.ok(res, { saved: saved });
  }),

  saveFile: asyncHandler(async function (req, res) {
    const node = await driveNodeModel.findFileById(req.params.nodeId);
    if (!node) {
      throw ApiError.notFound('File not found');
    }
    await savedFileModel.create(req.user.id, req.params.nodeId);
    return ApiResponse.created(res, { saved: true });
  }),

  unsaveFile: asyncHandler(async function (req, res) {
    await savedFileModel.remove(req.user.id, req.params.nodeId);
    return ApiResponse.ok(res, { saved: false });
  }),
};
