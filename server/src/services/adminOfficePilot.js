"use strict";

const {createHash} = require("node:crypto");
const {resolvePrivateDocumentPreview, permissionDigest, COMPLETE_PERMISSION_FIELDS} = require("./privateDocumentPreview");
const {isHeld} = require("./academicReviewHold");
const SLOT_TYPES = new Map([
  ["private-office-bfs-docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  ["private-office-bfs-pptx", "application/vnd.openxmlformats-officedocument.presentationml.presentation"],
]);
const FOLDER = "application/vnd.google-apps.folder";
const ID = /^[A-Za-z0-9_-]{10,128}$/;
const OWNER = /^[A-Za-z0-9_-]{1,128}$/;
const SHA = /^[a-f0-9]{64}$/;
const VERSION = /^[1-9][0-9]{0,29}$/;
const ORIGINAL_LIMIT = 256 * 1024;
const isPilotAlias = alias => SLOT_TYPES.has(alias);
const matches = (re, s) => typeof s === "string" && re.test(s);
let outstanding = 0;

function receipt(raw, alias, env) {
  if (!isPilotAlias(alias) || typeof raw !== "string" || Buffer.byteLength(raw) > 8192) return null;
  const c = JSON.parse(raw);
  const reserved = [env.GOOGLE_DRIVE_FOLDER_ID, env.GOOGLE_COMMUNITY_REVIEW_FOLDER_ID, env.PRIVATE_THUMBNAIL_DRIVE_FOLDER_ID,
    env.GOOGLE_DOCUMENT_PREVIEW_FOLDER_ID].filter(Boolean);
  const ids = [c.sourceFolderId,c.derivativeFolderId,c.rootId];
  if (!env.GOOGLE_DRIVE_FOLDER_ID || ids.some(id => !matches(ID,id) || reserved.includes(id)) ||
      new Set(ids).size !== ids.length || !matches(OWNER,c.ownerPermissionId) ||
      !Array.isArray(c.entries) || c.entries.length !== SLOT_TYPES.size) return null;
  const aliases = new Set();
  for (const e of c.entries) {
    if (!isPilotAlias(e.slot) || aliases.has(e.slot) ||
        !matches(ID,e.sourceId) || !matches(ID,e.derivative?.id) ||
        [e.sourceId,e.derivative.id].some(id=>ids.includes(id) || reserved.includes(id)) ||
        !matches(SHA,e.sourceSha256) || !matches(SHA,e.derivative.sha256) || !matches(VERSION,e.version) ||
        !Array.isArray(e.chain) || e.chain.length !== 3 ||
        e.chain.some((x,i)=>x?.id !== [e.sourceId,c.sourceFolderId,c.rootId][i] || !matches(SHA,x.aclSha256))) return null;
    ids.push(e.sourceId,e.derivative.id);
    if (new Set(ids).size !== ids.length) return null;
    aliases.add(e.slot);
  }
  return {c,e:c.entries.find(e=>e.slot===alias)};
}

async function separatedFromCatalog(env,privateRoots,rootId,get) {
    for (const origin of [env.GOOGLE_DRIVE_FOLDER_ID,env.GOOGLE_COMMUNITY_REVIEW_FOLDER_ID].filter(Boolean)) {
      if (origin===rootId) return false;
      let id = origin;
      const seen = new Set();
      while (id) {
        if (privateRoots.has(id) || seen.size >= 8 || seen.has(id) || !matches(ID,id)) return false;
        seen.add(id);
        const p = await get(id,"id,mimeType,parents,trashed");
        if (p?.id !== id || p.mimeType !== FOLDER || p.trashed !== false ||
            (p.parents != null && (!Array.isArray(p.parents) || p.parents.length>1))) return false;
        id = p.parents?.[0];
      }
    }
    return true;
}

async function resolveAdminOfficePilot(user, alias, deps = {}) {
  const env = deps.env ?? process.env;
  if (user?.role !== "admin" || !env.STUDYKARLE_ADMIN_OFFICE_PILOT || outstanding >= 2) return null;
  outstanding++;
  try {
    const parsed = receipt(env.STUDYKARLE_ADMIN_OFFICE_PILOT,alias,env);
    if (!parsed) return null;
    const {c,e} = parsed;
    if ([e.sourceId,e.derivative.id,c.sourceFolderId,c.derivativeFolderId,c.rootId].some(deps.isHeld ?? isHeld)) return null;
    const drive = deps.drive ?? require("./driveService").getDriveClient();
    const request = {timeout:1200,retry:false,signal:AbortSignal.timeout(3000)};
    const get = async (id, fields) => (await drive.files.get({fileId:id,fields},request)).data;
    const [identity,root,src] = await Promise.all([
      drive.about.get({fields:"user(permissionId)"},request),
      get("root","id"),
      get(e.sourceId,"id,name,mimeType,version,modifiedTime,parents,owners(permissionId),sha256Checksum,size,trashed,shared,driveId,capabilities(canDownload)")
    ]);
    if (identity.data?.user?.permissionId !== c.ownerPermissionId || root?.id !== c.rootId ||
        src?.id !== e.sourceId || src.version !== e.version || src.mimeType !== SLOT_TYPES.get(alias) ||
        src.shared !== false || src.trashed !== false || src.driveId || src.owners?.length !== 1 ||
        src.owners[0]?.permissionId !== c.ownerPermissionId ||
        src.parents?.length !== 1 || src.parents[0] !== c.sourceFolderId ||
        src.sha256Checksum !== e.sourceSha256 || src.capabilities?.canDownload !== true ||
        !VERSION.test(src.size ?? "") || Number(src.size)>ORIGINAL_LIMIT ||
        !Number.isFinite(Date.parse(src.modifiedTime))) return null;
    const privateRoots = new Set([c.sourceFolderId,c.derivativeFolderId]);
    if (!await separatedFromCatalog(env,privateRoots,c.rootId,get)) return null;
    const privateFolderFlags = "id,mimeType,parents,trashed,shared,driveId,owners(permissionId)";
    for(const id of privateRoots) {
      const [meta,acl] = await Promise.all([
        get(id,privateFolderFlags),
        drive.permissions.list({fileId:id,pageSize:100,includePermissionsForView:"published",
          fields: COMPLETE_PERMISSION_FIELDS},request)
      ]);
      if (meta?.id !== id || meta.mimeType !== FOLDER || meta.shared !== false || meta.trashed !== false ||
          meta.driveId || meta.parents?.length !== 1 || meta.parents[0] !== c.rootId ||
          meta.owners?.length !== 1 || meta.owners[0]?.permissionId !== c.ownerPermissionId ||
          !permissionDigest(acl.data,c.ownerPermissionId,false)) return null;
    }
    const node={drive_id:e.sourceId,mime_type:src.mimeType,modified_time:src.modifiedTime,parent_drive_id:c.sourceFolderId};
    const pdf=await (deps.resolve ?? resolvePrivateDocumentPreview)(node,{
      folderId:c.derivativeFolderId,libraryId:c.sourceFolderId,reviewId:env.GOOGLE_COMMUNITY_REVIEW_FOLDER_ID,drive,
      sourcePilot:JSON.stringify({ownerPermissionId:c.ownerPermissionId,
        sources:[{sourceId:e.sourceId,version:e.version,chain:e.chain,derivative:e.derivative}]})
    });
    if (pdf?.driveId !== e.derivative.id || pdf.sha256 !== e.derivative.sha256) return null;
    return {node,pdf,original:{size:Number(src.size),sha256:e.sourceSha256}};
  } catch { return null; }
  finally { outstanding--; }
}

const fileName = alias => alias === "private-office-bfs-docx" ? "BFS Queue Lab.docx" : "BFS Queue to Shortest Path.pptx";
const matchesOriginal = (bytes, expected) => Buffer.isBuffer(bytes) && bytes.length === expected.size &&
  createHash("sha256").update(bytes).digest("hex") === expected.sha256;
function createAdminOfficeStorageCheck({env,getDriveClient,now=Date.now}) {
  let started=false;
  return async () => {
    if (started || env.NODE_ENV !== "production" || !env.STUDYKARLE_ADMIN_OFFICE_STORAGE_CHECK) return null;
    started=true;
    try {
      const raw=env.STUDYKARLE_ADMIN_OFFICE_STORAGE_CHECK;
      if (typeof raw !== "string" || Buffer.byteLength(raw)>2048) return {status:"configuration-rejected"};
      const c=JSON.parse(raw);
      const ms=Date.parse(c.until), time=now();
      if (!Number.isFinite(ms) || c.until!==new Date(ms).toISOString() || ms<=time || ms-time>900000 ||
          !/^[^@\s]{1,100}@[^@\s]{1,150}$/.test(c.ownerEmail??"") || !matches(ID,c.folderId) ||
          !Array.isArray(c.files) || c.files.length!==2) return {status:"configuration-rejected"};
      const ids=new Set([c.folderId]);
      for(const file of c.files) {
        if (!matches(ID,file?.id) || ids.has(file.id) || !matches(SHA,file.sha256) ||
            !Number.isSafeInteger(file.size) || file.size<5 || file.size>8*1024*1024) return {status:"configuration-rejected"};
        ids.add(file.id);
      }
      if ([env.GOOGLE_DRIVE_FOLDER_ID,env.GOOGLE_COMMUNITY_REVIEW_FOLDER_ID,env.PRIVATE_THUMBNAIL_DRIVE_FOLDER_ID].some(id=>ids.has(id)))
        return {status:"configuration-rejected"};
      const drive=getDriveClient(), request={timeout:1500,retry:false,signal:AbortSignal.timeout(6500)};
      const get=async(id,fields)=>(await drive.files.get({fileId:id,fields},request)).data;
      const [about,root]=await Promise.all([drive.about.get({fields:"user(permissionId,emailAddress)"},request),get("root","id")]);
      const owner=about.data?.user?.permissionId;
      if (!matches(OWNER,owner) || about.data?.user?.emailAddress?.toLowerCase()!==c.ownerEmail.toLowerCase() ||
          !matches(ID,root?.id) || ids.has(root.id)) return {status:"identity-not-verified"};
      if (!await separatedFromCatalog(env,new Set([c.folderId]),root.id,get)) return {status:"private-storage-not-verified"};
      for(const id of ids) {
        const expected=c.files.find(file=>file.id===id);
        const [meta,acl]=await Promise.all([
          get(id,"id,mimeType,parents,trashed,shared,driveId,owners(permissionId),sha256Checksum,size"),
          drive.permissions.list({fileId:id,pageSize:100,includePermissionsForView:"published",fields: COMPLETE_PERMISSION_FIELDS},request),
        ]);
        if (meta?.id!==id || meta.trashed!==false || meta.shared!==false || meta.driveId ||
            meta.owners?.length!==1 || meta.owners[0]?.permissionId!==owner ||
            meta.parents?.length!==1 || meta.parents[0]!== (expected ? c.folderId : root.id) ||
            meta.mimeType!==(expected ? "application/pdf" : FOLDER) ||
            (expected && (meta.sha256Checksum!==expected.sha256 || meta.size!==String(expected.size))) ||
            !permissionDigest(acl.data,owner,false)) return {status:"private-storage-not-verified"};
      }
      return {status:"verified"};
    } catch { return {status:"provider-check-failed"}; }
  };
}


module.exports={createAdminOfficeStorageCheck,isPilotAlias,resolveAdminOfficePilot,fileName,matchesOriginal,ORIGINAL_LIMIT};

