"use strict";

// Use one caller-owned AbortSignal for OAuth token exchange, Drive metadata,
// and thumbnail streaming. No provider operation is allowed to outlive it.
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const DRIVE_URL = "https://www.googleapis.com/drive/v3/files/";
const MAX_JSON = 64 * 1024;

async function readBytes(response, limit) {
  if (!response.ok || !response.body || Number(response.headers.get("content-length")) > limit) {
    await response.body?.cancel();
    return null;
  }
  const reader = response.body.getReader();
  let length = 0;
  const chunks = [];
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit) {
        await reader.cancel();
        return null;
      }
      chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks, length);
  } finally { reader.releaseLock(); }
}
async function readJson(response) {
  const bytes = await readBytes(response, MAX_JSON);
  return bytes ? JSON.parse(bytes.toString("utf8")) : null;
}

function createGuestThumbnailProvider({ fetchImpl = globalThis.fetch, config = () => require("../config/env").google } = {}) {
  return async function getGuestThumbnail(id, { maxBytes, expectedModifiedTime, expectedParentId, expectedSizeBytes, width, signal }) {
    try {
      signal.throwIfAborted();
      const { clientId, clientSecret, refreshToken } = config();
      if (!clientId || !clientSecret || !refreshToken) return null;
      const token = await readJson(await fetchImpl(TOKEN_URL, {
        method: "POST", redirect: "error", signal,
        body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret,
          refresh_token: refreshToken, grant_type: "refresh_token" }),
      }));
      signal.throwIfAborted();
      if (typeof token?.access_token !== "string" || !token.access_token) return null;
      const headers = { Authorization: "Bearer " + token.access_token };
      const metaUrl = DRIVE_URL + encodeURIComponent(id) + "?" + new URLSearchParams({
        fields: "thumbnailLink,hasThumbnail,mimeType,modifiedTime,trashed,parents,size",
      });
      const meta = await readJson(await fetchImpl(metaUrl, { headers, redirect: "error", signal }));
      signal.throwIfAborted();
      if (!meta || meta.trashed || meta.mimeType !== "application/pdf" ||
          Date.parse(meta.modifiedTime) !== Date.parse(expectedModifiedTime) ||
          Number(meta.size) !== expectedSizeBytes ||
          meta.parents?.length !== 1 || meta.parents[0] !== expectedParentId ||
          typeof meta.thumbnailLink !== "string") return null;
      const url = new URL(meta.thumbnailLink.replace(/=s\d+$/, "=s" + width));
      // Do not send the bearer token to a non-Google host or follow redirects.
      if (url.protocol !== "https:" || url.username || url.password || url.port ||
          !/^lh[0-9]+\.googleusercontent\.com$/.test(url.hostname)) return null;
      const response = await fetchImpl(url, { headers, redirect: "error", signal });
      const mimeType = response.headers.get("content-type");
      const buffer = await readBytes(response, maxBytes);
      signal.throwIfAborted();
      return buffer ? { mimeType, buffer } : null;
    } catch {
      // Public failure is a placeholder; never log provider URLs or credentials.
      return null;
    }
  };
}
const getGuestThumbnail = createGuestThumbnailProvider();

async function ownerToken(fetchImpl, config, signal) {
  const { clientId, clientSecret, refreshToken } = config();
  if (!clientId || !clientSecret || !refreshToken) return null;
  const token=await readJson(await fetchImpl(TOKEN_URL,{method:"POST",redirect:"error",signal,
    body:new URLSearchParams({client_id:clientId,client_secret:clientSecret,refresh_token:refreshToken,grant_type:"refresh_token"})}));
  return typeof token?.access_token==="string" && token.access_token ? token.access_token : null;
}

function createOwnerPageProvider({store, fetchImpl=globalThis.fetch, config=()=>require("../config/env").google,
  render=(pdf,options)=>require("./ownerPageOneRender").renderOwnerPageOne(pdf,options)}={}) {
  return async function getOwnerPageThumbnail(id, {expectedModifiedTime,expectedParentId,expectedSizeBytes,signal,reserveSource=()=>true,report=()=>{}}) {
    try {
      signal.throwIfAborted();
      if(!Number.isSafeInteger(expectedSizeBytes) || expectedSizeBytes<8 || expectedSizeBytes>6*1024*1024) return null;
      report("provider-auth");
      const token=await ownerToken(fetchImpl,config,signal);
      signal.throwIfAborted();
      if(!token) return null;
      const headers={Authorization:"Bearer "+token};
      const sourceUrl=DRIVE_URL+encodeURIComponent(id);
      const metaUrl=sourceUrl+"?"+new URLSearchParams({fields:"id,mimeType,modifiedTime,trashed,parents,size,version,sha256Checksum,thumbnailLink"});
      // Fetch metadata before and after the bounded PDF read. The receipt is
      // bound to mirror version metadata; current provider version and digest
      // must also be real and agree across the read. No full PDF is returned.
      report("metadata-check");
      const meta=await readJson(await fetchImpl(metaUrl,{headers,redirect:"error",signal}));
      signal.throwIfAborted();
      const matches=m=>m?.id===id && m.trashed===false && m.mimeType==="application/pdf" &&
        Date.parse(m.modifiedTime)===Date.parse(expectedModifiedTime) && Number(m.size)===expectedSizeBytes &&
        m.parents?.length===1 && m.parents[0]===expectedParentId && /^[1-9][0-9]*$/.test(m.version||"") &&
        /^[0-9a-f]{64}$/.test(m.sha256Checksum||"");
      if(!matches(meta)) return null;
      // Recheck provider metadata even for derivative hits. Only isolated,
      // decoded and re-encoded pixels can cross the public boundary.
      const finish = async image => {
        signal.throwIfAborted();
        if (!image) return null;
        if (store) report("cache-write");
        if (store) await store.storePage(id, expectedModifiedTime, image);
        return { mimeType: "image/webp", bytes: image };
      };
      if (store) {
        const sanitize = async (bytes, mime) => {
          signal.throwIfAborted();
          const type = require("./guestPdfThumbnail").rasterMime(bytes);
          if (!type || type !== mime?.split(";")[0].trim().toLowerCase()) return null;
          return render(bytes, { signal, raster: true });
        };
        report("cache-read");
        const row = await store.currentRaster(id, expectedModifiedTime);
        if (row) {
          const image = await sanitize(row.bytes, row.mime_type);
          if (image) return { mimeType: "image/webp", bytes: image };
        }
        if (meta.thumbnailLink) {
          report("provider-raster");
          const url = new URL(meta.thumbnailLink.replace(/=s\d+$/, "=s320"));
          if (url.protocol === "https:" && !url.username && !url.password && !url.port &&
              /^lh[0-9]+\.googleusercontent\.com$/.test(url.hostname)) {
            const raster = await fetchImpl(url, { headers, redirect: "error", signal });
            const image = await sanitize(await readBytes(raster, 512 * 1024), raster.headers.get("content-type"));
            if (image) {
              const check = await readJson(await fetchImpl(metaUrl,{headers,redirect:"error",signal}));
              if (!matches(check) || check.version !== meta.version || check.sha256Checksum !== meta.sha256Checksum) return null;
              return await finish(image);
            }
          }
        }
      }
      signal.throwIfAborted();
      if (!reserveSource()) return null;
      report("source-verification");
      const response=await fetchImpl(sourceUrl+"?alt=media",{headers,redirect:"error",signal});
      if(response.headers.get("content-type")?.split(";")[0]!=="application/pdf") {await response.body?.cancel();return null;}
      const bytes=await readBytes(response,expectedSizeBytes);
      signal.throwIfAborted();
      if(!bytes || bytes.length!==expectedSizeBytes ||
        require("node:crypto").createHash("sha256").update(bytes).digest("hex")!==meta.sha256Checksum) return null;
      const after=await readJson(await fetchImpl(metaUrl,{headers,redirect:"error",signal}));
      signal.throwIfAborted();
      if(!matches(after) || after.version!==meta.version || after.sha256Checksum!==meta.sha256Checksum) return null;
      report("page-render");
      const image=await render(bytes,{signal});
      signal.throwIfAborted();
      return await finish(image);
    } catch {return null;}
  };
}
const getOwnerPageThumbnail=createOwnerPageProvider({
  store: {
    currentRaster: (...args) => require("../models/driveThumbnailModel").currentRaster(...args),
    storePage: (...args) => require("../models/driveThumbnailModel").storePage(...args),
  },
});
module.exports = { createGuestThumbnailProvider, getGuestThumbnail, createOwnerPageProvider, getOwnerPageThumbnail };
