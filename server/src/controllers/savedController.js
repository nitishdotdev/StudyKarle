const savedNoteModel = require('../models/savedNoteModel');
const appResource = require('../services/applicationResourceView');
const savedFileModel = require('../models/savedFileModel');
const noteModel = require('../models/noteModel');
const driveNodeModel = require('../models/driveNodeModel');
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

// Every row in one saved list shares the caller's entitlement, so it is
// resolved once per request instead of once per row.
async function decorateNotes(user, notes) {
  const rows = notes || [];
  if (!rows.length) return rows;
  const entitlement = await materialGate.resolveEntitlement(user);
  for (let i = 0; i < rows.length; i++) {
    applyDecision(rows[i], await materialGate.authorizeNote(user, rows[i], entitlement));
  }
  return rows;
}

// Loads all saved files in one query and their ancestor chains in one batched
// walk (one query per tree level), then decorates each row. Rows whose Drive
// node no longer exists are left undecorated, as before.
async function decorateFiles(user, files) {
  const rows = files || [];
  if (!rows.length) return rows;
  const raws = await driveNodeModel.findFilesByIds(rows.map((row) => row.driveId));
  const rawById = new Map(raws.map((raw) => [raw.drive_id, raw]));
  const found = rows.filter((row) => rawById.has(row.driveId));
  if (!found.length) return rows;
  const ancestorsById = await driveNodeModel.findAncestorsForNodes(
    found.map((row) => ({
      nodeId: row.driveId,
      parentDriveId: rawById.get(row.driveId).parent_drive_id,
    }))
  );
  const entitlement = await materialGate.resolveEntitlement(user);
  for (const row of found) {
    const raw = Object.assign({}, rawById.get(row.driveId), {
      ancestors: ancestorsById.get(row.driveId) || [],
    });
    const decision = await materialGate.authorizeDriveNode(user, raw, entitlement);
    applyDecision(row, decision);
    row.hasPrivateThumbnail = hasPrivateListThumbnail(raw, decision);
  }
  return rows;
}

module.exports = {
  list: asyncHandler(async function (req, res) {
    const [notes, files] = await Promise.all([
      savedNoteModel.findByUser(req.user.id),
      savedFileModel.findByUser(req.user.id),
    ]);
    await decorateNotes(req.user, notes);
    await decorateFiles(req.user, files);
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
