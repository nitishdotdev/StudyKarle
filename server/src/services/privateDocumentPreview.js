"use strict";
const { createHash } = require("node:crypto");
const FOLDER = "application/vnd.google-apps.folder";
const ID = /^[A-Za-z0-9_-]{10,128}$/;
const PERMISSION_ID = /^[A-Za-z0-9_-]{1,128}$/;
const VERSION = /^[1-9][0-9]{0,29}$/;
const SHA256 = /^[a-f0-9]{64}$/;
const PILOT_MIMES = new Set([
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
]);
const PERMISSION_ROLES = new Set(["owner","writer","commenter","reader"]);
const COMPLETE_PERMISSION_FIELDS = "nextPageToken,permissions(id,type,role,deleted,allowFileDiscovery,pendingOwner,expirationTime,view,inheritedPermissionsDisabled,permissionDetails(permissionType,role,inherited,inheritedFrom))";
// Independent, opt-in source ACL receipts. Derivative access remains owner-only.
function parseSourcePilot(raw) {
  if (raw == null || raw === "") return null;
  if (typeof raw !== "string" || Buffer.byteLength(raw) > 8192) throw new Error("Invalid Office source pilot");
  const parsed = JSON.parse(raw);
  const keys = (value, expected) => value != null && !Array.isArray(value) &&
    typeof value === "object" && Object.keys(value).sort().join(",") === expected;
  if (!keys(parsed, "ownerPermissionId,sources") || typeof parsed.ownerPermissionId !== "string" ||
      !PERMISSION_ID.test(parsed.ownerPermissionId) || !Array.isArray(parsed.sources) ||
      parsed.sources.length < 1 || parsed.sources.length > 2) throw new Error("Invalid Office source pilot");
  const sources = new Map();
  for (const item of parsed.sources) {
    if (!keys(item, "chain,derivative,sourceId,version") || !validId(item.sourceId) || sources.has(item.sourceId) ||
        !keys(item.derivative, "id,sha256") || !validId(item.derivative.id) ||
        typeof item.derivative.sha256 !== "string" || !SHA256.test(item.derivative.sha256) ||
        typeof item.version !== "string" || !VERSION.test(item.version) ||
        !Array.isArray(item.chain) || item.chain.length < 3 || item.chain.length > 9 ||
        item.chain[0]?.id !== item.sourceId) throw new Error("Invalid Office source receipt");
    const seen = new Set();
    for (const entry of item.chain) {
      if (!keys(entry, "aclSha256,id") || !validId(entry.id) || seen.has(entry.id) ||
          typeof entry.aclSha256 !== "string" || !SHA256.test(entry.aclSha256))
        throw new Error("Invalid Office source ancestry");
      seen.add(entry.id);
    }
    sources.set(item.sourceId,item);
  }
  return { ownerPermissionId: parsed.ownerPermissionId, sources };
}
function permissionDigest(data, owner, shared) {
  if (!data || data.nextPageToken || !Array.isArray(data.permissions)) return null;
  const entries = new Map();
  for (const permission of data.permissions) {
    if (permission?.deleted === true) continue;
    if (permission?.type !== "user" || typeof permission.id !== "string" ||
        !PERMISSION_ID.test(permission.id) || entries.has(permission.id) ||
        !PERMISSION_ROLES.has(permission.role) ||
        (permission.role === "owner") !== (permission.id === owner) ||
        (permission.allowFileDiscovery != null && permission.allowFileDiscovery !== false) ||
        (permission.pendingOwner != null && permission.pendingOwner !== false) ||
        (permission.inheritedPermissionsDisabled != null && permission.inheritedPermissionsDisabled !== false) ||
        permission.expirationTime != null || permission.view != null ||
        (permission.permissionDetails != null && !Array.isArray(permission.permissionDetails))) return null;
    const details = new Set();
    for (const detail of permission.permissionDetails ?? []) {
      if (detail?.permissionType !== "file" || !PERMISSION_ROLES.has(detail.role) ||
          (detail.role === "owner") !== (permission.id === owner) ||
          typeof detail.inherited !== "boolean" || detail.inheritedFrom != null) return null;
      const entry = JSON.stringify([detail.role, detail.inherited]);
      if (details.has(entry)) return null;
      details.add(entry);
    }
    entries.set(permission.id, [permission.role, [...details].sort()]);
  }
  if (entries.get(owner)?.[0] !== "owner" || shared !== (entries.size > 1)) return null;
  return createHash("sha256").update(JSON.stringify([...entries].sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0))).digest("hex");
}
const { DERIVATIVE_LIMIT: LIMIT, isManagedDocumentSource } = require("./nativePreviewPolicy");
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
      (review && !validId(review)) || !isManagedDocumentSource(node) ||
      !Number.isFinite(Date.parse(node.modified_time))) return null;
  if (inFlight >= 2) return null;
  inFlight++;
  try {
    const drive = options.drive ?? require("./driveService").getDriveClient();
    const request = { timeout: 1200, retry: false, signal: AbortSignal.timeout(3000) };
    const policy = parseSourcePilot(options.sourcePilot ?? process.env.GOOGLE_DOCUMENT_PREVIEW_SOURCE_PILOT);
    const receipt = policy?.sources.get(sourceId);
    const owner = receipt && policy.ownerPermissionId;
    const sourceMeta = (item,id) => !receipt ? privateMeta(item,id) : (
      item?.id === id && item.trashed === false && typeof item.shared === "boolean" && !item.driveId &&
      Array.isArray(item.owners) && item.owners.length === 1 && item.owners[0]?.permissionId === owner
    );
    if (receipt) {
      if (!PILOT_MIMES.has(node.mime_type)) return null;
      const identity = (await drive.about.get({fields:"user(permissionId)"},request)).data?.user?.permissionId;
      if (identity !== owner || receipt.chain.some(entry => entry.id === folder || entry.id === review)) return null;
    }
    const get = async (id, fields) => (await drive.files.get({fileId:id,fields},request)).data;
    async function completeAcl(id) {
      return drive.permissions.list({
        fileId:id,pageSize:100,includePermissionsForView:"published",fields:COMPLETE_PERMISSION_FIELDS,
      },request);
    }
    async function privateAcl(id) {
      if (receipt) return permissionDigest((await completeAcl(id)).data,owner,false) !== null;
      const {data} = await drive.permissions.list({
        fileId:id,pageSize:100,fields:"nextPageToken,permissions(type,role,deleted)"
      },request);
      return !data?.nextPageToken && Array.isArray(data?.permissions) &&
        data.permissions.filter(p => p?.deleted !== true).length === 1 &&
        data.permissions.some(p => p?.deleted !== true && p?.type === "user" && p?.role === "owner");
    }
    const base = "id,mimeType,parents,driveId,shared,trashed";
    const sourceBase = base + (receipt ? ",owners(permissionId)" : "");
    const sourceFields = sourceBase + ",version,modifiedTime";
    const source = await get(sourceId, sourceFields);
    if (!sourceMeta(source,sourceId) || source.mimeType !== node.mime_type ||
        typeof source.version !== "string" || !VERSION.test(source.version) ||
        (receipt && source.version !== receipt.version) ||
        !Array.isArray(source.parents) || source.parents.length !== 1 || !validId(source.parents[0]) ||
        Date.parse(source.modifiedTime) !== Date.parse(node.modified_time) ||
        (!receipt && !await privateAcl(sourceId))) return null;
    if (node.parent_drive_id != null && node.parent_drive_id !== source.parents[0]) return null;
    const sourceAncestors = new Set([sourceId,folder,review]);
    const pinItems = receipt ? [source] : [];
    let foundLibrary = false;
    let sourceParent = source.parents[0];
    for (let depth = 0; ; depth++) {
      if (depth >= 8 || !validId(sourceParent) || sourceAncestors.has(sourceParent)) return null;
      sourceAncestors.add(sourceParent);
      if (receipt && receipt.chain[pinItems.length]?.id !== sourceParent) return null;
      const item = await get(sourceParent,sourceBase);
      if (!sourceMeta(item,sourceParent) || item.mimeType !== FOLDER ||
          (!receipt && !await privateAcl(sourceParent))) return null;
      if (sourceParent === library) foundLibrary = true;
      if (!receipt && foundLibrary) break;
      if (receipt) {
        pinItems.push(item);
        if (pinItems.length === receipt.chain.length) {
          const root = await get("root","id");
          if (!foundLibrary || root?.id !== sourceParent || (item.parents != null &&
              (!Array.isArray(item.parents) || item.parents.length !== 0))) return null;
          // Recheck the real My Drive root on the derivative traversal under the strict owner-only policy.
          sourceAncestors.delete(sourceParent);
          break;
        }
      }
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
    if (!validId(id) || id === sourceId || seen.has(id) || (receipt && id !== receipt.derivative.id)) return null;
    const pdf = await get(id,base + ",name,size" + (receipt ? ",sha256Checksum" : ""));
    if (!privateMeta(pdf,id) || pdf.name !== name || pdf.mimeType !== "application/pdf" ||
        (receipt && pdf.sha256Checksum !== receipt.derivative.sha256) ||
        pdf.parents?.length !== 1 || pdf.parents[0] !== folder ||
        typeof pdf.size !== "string" || !/^[1-9][0-9]{0,7}$/.test(pdf.size) ||
        Number(pdf.size) > LIMIT || !await privateAcl(id)) return null;
    if (receipt) {
      // Recheck the current ordered ancestry and ACLs near delivery, from the
      // drive root down. No result from Drive's permission API is cached.
      for (let index = pinItems.length - 1; index >= 0; index--) {
        const item = pinItems[index];
        const [current, response] = await Promise.all([
          get(item.id,index === 0 ? sourceFields : sourceBase),
          completeAcl(item.id)
        ]);
        if (!sourceMeta(current,item.id) || current.shared !== item.shared ||
            current.mimeType !== item.mimeType ||
            JSON.stringify(current.parents ?? []) !== JSON.stringify(item.parents ?? []) ||
            (index === 0 && (current.version !== source.version || current.modifiedTime !== source.modifiedTime)) ||
            permissionDigest(response.data,owner,current.shared) !== receipt.chain[index].aclSha256) return null;
      }
    } else {
      const fresh = await get(sourceId,sourceFields);
      if (!privateMeta(fresh,sourceId) || fresh.version !== source.version ||
          fresh.mimeType !== source.mimeType || fresh.modifiedTime !== source.modifiedTime ||
          fresh.parents?.length !== 1 || fresh.parents[0] !== source.parents[0]) return null;
    }
    return {
      driveId:id,sizeBytes:Number(pdf.size),
      ...(receipt ? {sha256:receipt.derivative.sha256} : {}),
    };
  } catch {
    return null;
  } finally {
    inFlight--;
  }
}
module.exports = { resolvePrivateDocumentPreview, artifactName, permissionDigest, COMPLETE_PERMISSION_FIELDS };
