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
module.exports = { createGuestThumbnailProvider, getGuestThumbnail };
