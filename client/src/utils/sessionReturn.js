import { isApplicationUuid, isSupportedCacheVersion, useUuidCache } from "./recentResources.js";
const KEY = "studykarle:returnTo";

function defaultStorage() {
  try { return typeof window === "undefined" ? null : window.sessionStorage || null; }
  catch (_) { return null; }
}

function storageFor(options) {
  try { return (options && options.storage) || defaultStorage(); }
  catch (_) { return null; }
}
export function isSafeReturnPath(path, options) {
  if (!isSupportedCacheVersion(options)) return false;
  if (typeof path !== "string" || !path.startsWith("/") || path.startsWith("//") ||
      path.includes("\\") || /[\u0000-\u001f\u007f]/.test(path)) {
    return false;
  }
  const origin = "https://studykarle.me";
  const target = new URL(path, origin);
  if (useUuidCache(options)) {
    const resource = target.pathname.match(/^\/(drive\/(?:file|folder)|explore\/f|resource)\/([^/]+)/i);
    if (resource) {
      const id = resource[2];
      const adminOfficeSlot = resource[1].toLowerCase() === "drive/file" && ["private-office-bfs-docx", "private-office-bfs-pptx"].includes(id);
      if (!adminOfficeSlot && !isApplicationUuid(id)) return false;
    }
    const note = target.pathname.match(/^\/notes\/([^/]+)/i);
    if (note && (!/^[1-9][0-9]{0,15}$/.test(note[1]) || !Number.isSafeInteger(Number(note[1])))) return false;
    if (target.pathname.toLowerCase() === "/access/guest" && target.searchParams.has("resource") &&
      !isApplicationUuid(target.searchParams.get("resource"))) return false;
  }
  return target.origin === origin &&
    !/^\/(login|signup|forgot-password|auth)(?:\/|$)/i.test(target.pathname);
}

export function authReturnQuery(redirectTo, options) {
  return isSafeReturnPath(redirectTo, options) ? "?" + new URLSearchParams({ returnTo: redirectTo }) : "";
}

export function saveReturnTo(path, options) {
  const storage = storageFor(options);
  if (!storage || !isSafeReturnPath(path, options)) {
    return false;
  }
  try {
    storage.setItem(KEY, path);
    return true;
  } catch (err) {
    return false;
  }
}

export function readReturnTo(options) {
  if (!isSupportedCacheVersion(options)) return "";
  const storage = storageFor(options);
  if (!storage) {
    return "";
  }
  let raw = "";
  try {
    raw = storage.getItem(KEY) || "";
  } catch (err) {
    return "";
  }
  if (isSafeReturnPath(raw, options)) return raw;
  if (useUuidCache(options) && raw) {
    try { storage.removeItem(KEY); } catch (_) {}
  }
  return "";
}

export function clearReturnTo(options) {
  if (!isSupportedCacheVersion(options)) return;
  const storage = storageFor(options);
  if (!storage) {
    return;
  }
  try {
    storage.removeItem(KEY);
  } catch (err) {}
}
