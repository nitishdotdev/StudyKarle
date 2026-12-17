"use strict";
const { createHash } = require("node:crypto");
const TYPES = new Set([
  "application/msword","application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation"
]);
const FOLDER = "application/vnd.google-apps.folder";
const ID = /^[A-Za-z0-9_-]{10,128}$/;
const { DERIVATIVE_LIMIT: LIMIT } = require("./nativePreviewPolicy");
let inFlight = 0;
function validId(value) { return typeof value === "string" && ID.test(value); }
function privateMeta(item, id) {
  return item?.id === id && item.trashed === false && item.shared === false && !item.driveId;
}
function artifactName(sourceId, version) {
  return createHash("sha256").update([sourceId,version,"studykarle-office-v1"].join("\n")).digest("hex")+".pdf";
}
async function resolvePrivateDocumentPreview(node, options = {}) {
  const folder = options.folderId ?? process.env.GOOGLE_DOCUMENT_PREVIEW_FOLDER_ID;
  const library = options.libraryId ?? process.env.GOOGLE_DRIVE_FOLDER_ID;
  const review = options.reviewId ?? process.env.GOOGLE_COMMUNITY_REVIEW_FOLDER_ID;
  const sourceId = node?.drive_id;
  if (!validId(sourceId) || !validId(folder) || !validId(library) ||
      (review && !validId(review)) || !TYPES.has(node.mime_type) ||
      !Number.isFinite(Date.parse(node.modified_time))) return null;
  if (inFlight >= 2) return null;
  inFlight++;
  try {
    const drive = options.drive ?? require("./driveService").getDriveClient();
    const request = { timeout: 1200, retry: false, signal: AbortSignal.timeout(3000) };
    const get = async (id, fields) => (await drive.files.get({fileId:id,fields},request)).data;
    async function privateAcl(id) {
      const {data} = await drive.permissions.list({
        fileId:id,pageSize:100,fields:"nextPageToken,permissions(type,role,deleted)"
      },request);
      return !data?.nextPageToken && Array.isArray(data?.permissions) &&
        data.permissions.filter(p => p?.deleted !== true).length === 1 &&
        data.permissions.some(p => p?.deleted !== true && p?.type === "user" && p?.role === "owner");
    }
    const base = "id,mimeType,parents,driveId,shared,trashed";
    const sourceFields = base + ",version,modifiedTime";
    const source = await get(sourceId, sourceFields);
    if (!privateMeta(source,sourceId) || source.mimeType !== node.mime_type ||
        typeof source.version !== "string" || !/^[1-9][0-9]{0,29}$/.test(source.version) ||
        !Array.isArray(source.parents) || source.parents.length !== 1 || !validId(source.parents[0]) ||
        Date.parse(source.modifiedTime) !== Date.parse(node.modified_time) ||
        !await privateAcl(sourceId)) return null;
    if (node.parent_drive_id != null && node.parent_drive_id !== source.parents[0]) return null;
    const sourceAncestors = new Set([sourceId,folder,review]);
    let sourceParent = source.parents[0];
    for (let depth = 0; ; depth++) {
      if (depth >= 8 || !validId(sourceParent) || sourceAncestors.has(sourceParent)) return null;
      sourceAncestors.add(sourceParent);
      const item = await get(sourceParent,base);
      if (!privateMeta(item,sourceParent) || item.mimeType !== FOLDER ||
          !await privateAcl(sourceParent)) return null;
      if (sourceParent === library) break;
      if (!Array.isArray(item.parents) || item.parents.length !== 1) return null;
      sourceParent = item.parents[0];
    }
    const seen = new Set(sourceAncestors);
    seen.delete(folder);
    let current = folder;
    for (let depth = 0; ; depth++) {
      if (depth >= 8 || !validId(current) || seen.has(current)) return null;
      seen.add(current);
      const entry = await get(current,base);
      if (!privateMeta(entry,current) || entry.mimeType !== FOLDER || !await privateAcl(current)) return null;
      if (entry.parents != null && !Array.isArray(entry.parents)) return null;
      if (!entry.parents?.length) {
        const root = await get("root","id");
        if (root?.id !== current || current === folder) return null;
        break;
      }
      if (entry.parents.length !== 1) return null;
      current = entry.parents[0];
    }
    // The derivative folder must not contain either configured source tree.
    for (const excluded of [library,review].filter(Boolean)) {
      const ancestry = new Set();
      let ancestor = excluded;
      while (ancestor) {
        if (ancestry.size >= 8 || !validId(ancestor) || ancestry.has(ancestor) || ancestor === folder) return null;
        if (seen.has(ancestor) && ancestor !== library && ancestor !== review &&
            ancestor !== sourceId && !source.parents.includes(ancestor)) break;
        ancestry.add(ancestor);
        const item = await get(ancestor,"id,mimeType,parents,trashed");
        if (item?.id !== ancestor || item.trashed !== false || item.mimeType !== FOLDER ||
            (item.parents != null && (!Array.isArray(item.parents) || item.parents.length > 1))) return null;
        ancestor = item.parents?.[0];
      }
    }
    const name = artifactName(sourceId,source.version);
    const listed = (await drive.files.list({
      q: "'" + folder + "' in parents and name = '" + name + "' and trashed = false",
      corpora:"user", spaces:"drive", pageSize:2, fields:"nextPageToken,incompleteSearch,files(id)"
    },request)).data;
    if (!listed || listed.nextPageToken || listed.incompleteSearch !== false || listed.files?.length !== 1) return null;
    const id = listed.files[0]?.id;
    if (!validId(id) || id === sourceId || seen.has(id)) return null;
    const pdf = await get(id,base + ",name,size");
    if (!privateMeta(pdf,id) || pdf.name !== name || pdf.mimeType !== "application/pdf" ||
        pdf.parents?.length !== 1 || pdf.parents[0] !== folder ||
        typeof pdf.size !== "string" || !/^[1-9][0-9]{0,7}$/.test(pdf.size) ||
        Number(pdf.size) > LIMIT || !await privateAcl(id)) return null;
    const fresh = await get(sourceId,sourceFields);
    if (!privateMeta(fresh,sourceId) || fresh.version !== source.version ||
        fresh.mimeType !== source.mimeType || fresh.modifiedTime !== source.modifiedTime ||
        fresh.parents?.length !== 1 || fresh.parents[0] !== source.parents[0]) return null;
    return {driveId:id,sizeBytes:Number(pdf.size)};
  } catch {
    return null;
  } finally {
    inFlight--;
  }
}
module.exports = { resolvePrivateDocumentPreview, artifactName };
