"use strict";

// An isolated, read-only Drive transport for the admin Office pilot.
// Never use the catalog OAuth credential, shared Drive client or Drive listing.
const DRIVE = "https://www.googleapis.com/drive/v3/";
const SCOPE = "https://www.googleapis.com/auth/drive.file";
const TOKEN = "https://oauth2.googleapis.com/token";
const TOKEN_INFO = "https://oauth2.googleapis.com/tokeninfo";
const ID = /^[A-Za-z0-9_-]{10,128}$/;
const OAUTH_ID = /^[A-Za-z0-9_-]{12,200}\.apps\.googleusercontent\.com$/;
const SECRET = /^[\x21-\x7e]{12,2048}$/;
const JSON_LIMIT = 64 * 1024;
const MEDIA_LIMIT = 8 * 1024 * 1024;
const FIELDS = "id,mimeType,version,modifiedTime,parents,owners(permissionId),sha256Checksum,size,trashed,shared,driveId,ownedByMe,isAppAuthorized,inheritedPermissionsDisabled,capabilities(canDownload)";
const FOLDER_FIELDS = "id,mimeType,parents,owners(permissionId),trashed,shared,driveId,ownedByMe,inheritedPermissionsDisabled";
const {COMPLETE_PERMISSION_FIELDS} = require("./privateDocumentPreview");

const rejected = () => new Error("Office Drive access unavailable");
const valid = (re, value) => typeof value === "string" && re.test(value);
let sharedProvider;
let mediaReads = 0;

async function bounded(response, limit) {
  if (!response.ok || !response.body || Number(response.headers.get("content-length")) > limit) {
    await response.body?.cancel();
    throw rejected();
  }
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const {done,value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) throw rejected();
      chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks, size);
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

function officeCredentials(env) {
  const clientId = env.STUDYKARLE_OFFICE_DRIVE_CLIENT_ID;
  const clientSecret = env.STUDYKARLE_OFFICE_DRIVE_CLIENT_SECRET;
  const refreshToken = env.STUDYKARLE_OFFICE_DRIVE_REFRESH_TOKEN;
  if (!valid(OAUTH_ID,clientId) || !valid(SECRET,clientSecret) || !valid(SECRET,refreshToken) ||
      !env.GOOGLE_CLIENT_ID || clientId === env.GOOGLE_CLIENT_ID ||
      clientId === env.GOOGLE_OAUTH_CLIENT_ID ||
      clientSecret === env.GOOGLE_CLIENT_SECRET || clientSecret === env.GOOGLE_OAUTH_CLIENT_SECRET ||
      refreshToken === env.GOOGLE_REFRESH_TOKEN) return null;
  return {clientId,clientSecret,refreshToken};
}

function createTokenProvider(credentials, fetcher = fetch, now = Date.now) {
  let cached, pending;
  let retryAfter = 0;
  const exactScope = value => typeof value === "string" && value.trim() === SCOPE;
  const json = async (url, init) => JSON.parse((await bounded(await fetcher(url,{
    ...init, redirect:"error", signal:AbortSignal.timeout(2500),
  }),JSON_LIMIT)).toString("utf8"));
  const refresh = async () => {
    const data = await json(TOKEN,{method:"POST",body:new URLSearchParams({
      grant_type:"refresh_token",client_id:credentials.clientId,
      client_secret:credentials.clientSecret,refresh_token:credentials.refreshToken,
    })});
    if (!valid(SECRET,data?.access_token) || data.token_type?.toLowerCase() !== "bearer" ||
        (data.scope != null && !exactScope(data.scope))) throw rejected();
    const info = await json(TOKEN_INFO,{method:"POST",headers:{
      "Content-Type":"application/x-www-form-urlencoded;charset=UTF-8",
      Authorization:"Bearer "+data.access_token,
    }});
    const seconds = Math.min(Number(info?.expires_in), Number(data.expires_in), 3600);
    if (info?.aud !== credentials.clientId || (info.azp != null && info.azp !== credentials.clientId) ||
        !exactScope(info.scope) || !Number.isSafeInteger(seconds) || seconds < 60) throw rejected();
    cached = {token:data.access_token,expiresAt:now()+seconds*1000};
    return cached.token;
  };
  return async () => {
    if (cached?.expiresAt > now()+30000) return cached.token;
    if (pending) return pending;
    if (now() < retryAfter) throw rejected();
    pending = refresh().catch(() => {
      cached = undefined;
      retryAfter = now()+5000;
      throw rejected();
    }).finally(() => { pending = undefined; });
    return pending;
  };
}

function createOfficeDriveReader(config, {getToken,fetcher = fetch}) {
  const files = new Set(config.entries.flatMap(e=>[e.sourceId,e.derivative.id]));
  const folders = new Set([config.sourceFolderId,config.derivativeFolderId,config.rootId]);
  if (files.size !== 4 || folders.size !== 3 ||
      [...files,...folders].some(id=>!valid(ID,id)) ||
      [...files].some(id=>folders.has(id))) throw rejected();

  async function get(path, params, limit = JSON_LIMIT) {
    try {
      const url = new URL(path, DRIVE);
      url.search = new URLSearchParams(params).toString();
      const response = await fetcher(url.toString(),{
        method:"GET",headers:{Authorization:"Bearer "+await getToken()},
        redirect:"error",signal:AbortSignal.timeout(limit === JSON_LIMIT ? 2500 : 8500),
      });
      return await bounded(response,limit);
    } catch { throw rejected(); }
  }
  const json = async (path, params) => JSON.parse((await get(path,params)).toString("utf8"));
  const file = id => "files/"+encodeURIComponent(id);
  return Object.freeze({
    async identity() { return (await json("about",{fields:"user(permissionId,emailAddress)"})).user; },
    async root() { return (await json("files/root",{fields:"id"})).id; },
    metadata(id) {
      if (files.has(id)) return json(file(id),{fields:FIELDS});
      if (folders.has(id)) return json(file(id),{fields:FOLDER_FIELDS});
      throw rejected();
    },
    acl(id) {
      if (!files.has(id) && !folders.has(id)) throw rejected();
      return json(file(id)+"/permissions",{
        pageSize:"100",includePermissionsForView:"published",fields:COMPLETE_PERMISSION_FIELDS,
      });
    },
    async read(id, limit) {
      if (!files.has(id) || !Number.isSafeInteger(limit) || limit < 1 || limit > MEDIA_LIMIT || mediaReads >= 2) throw rejected();
      mediaReads++;
      try { return await get(file(id),{alt:"media"},limit); }
      finally { mediaReads--; }
    },
  });
}

function getOfficeDriveReader(config, env) {
  const credentials = officeCredentials(env);
  if (!credentials) return null;
  if (!sharedProvider || Object.keys(credentials).some(key=>sharedProvider.credentials[key]!==credentials[key])) {
    sharedProvider = {credentials,getToken:createTokenProvider(credentials)};
  }
  return createOfficeDriveReader(config,{getToken:sharedProvider.getToken});
}

module.exports = {getOfficeDriveReader,createOfficeDriveReader,createTokenProvider,officeCredentials,SCOPE};
