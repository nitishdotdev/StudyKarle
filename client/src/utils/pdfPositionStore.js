import { discardLegacyCacheKeys, isApplicationUuid, isSupportedCacheVersion, useUuidCache } from "./recentResources.js";
const PREFIX = "studykarle:pdfpos:";
const UUID_PREFIX = "studykarle:pdfpos-uuid-v4:";


function defaultStorage() {
  try { return typeof window === "undefined" ? null : window.localStorage || null; }
  catch (_) { return null; }
}

function hasId(value) {
  return value != null && String(value) !== "";
}

function storageFor(options) {
  try { return (options && options.storage) || defaultStorage(); }
  catch (_) { return null; }
}
export function invalidateLegacyPdfPositions(storage = defaultStorage()) {
  discardLegacyCacheKeys(storage, key => key.startsWith(PREFIX) && key.includes(":drive:"));
}
function keyFor(userId, resourceId, options, storage) {
  const type = options?.resourceType || "note";
  const strict = useUuidCache(options);
  if (strict) {
    // Preserve unrelated browser metadata and historical numeric note positions.
    invalidateLegacyPdfPositions(storage);
    if (type === "drive") {
      if (!isApplicationUuid(resourceId)) return null;
      return UUID_PREFIX + encodeURIComponent(String(userId)) + ":drive:" + resourceId.toLowerCase();
    }
    if (type !== "note" || !/^[1-9][0-9]{0,15}$/.test(String(resourceId)) || !Number.isSafeInteger(Number(resourceId))) return null;
  }
  return PREFIX + String(userId) + ":" + String(type) + ":" + String(resourceId);
}

export function savePdfPosition(userId, resourceId, page, options) {
  if (!isSupportedCacheVersion(options)) return false;
  const storage = storageFor(options);
  const pageNumber = Number(page);
  if (
    !storage ||
    !hasId(userId) ||
    !hasId(resourceId) ||
    !Number.isInteger(pageNumber) ||
    pageNumber < 1
  ) {
    return false;
  }
  const key = keyFor(userId, resourceId, options, storage);
  if (!key) return false;
  try {
    storage.setItem(
      key,
      JSON.stringify({ page: pageNumber })
    );
    return true;
  } catch (err) {
    return false;
  }
}

export function readPdfPosition(userId, resourceId, options) {
  if (!isSupportedCacheVersion(options)) return null;
  const storage = storageFor(options);
  if (!storage || !hasId(userId) || !hasId(resourceId)) {
    return null;
  }
  const key = keyFor(userId, resourceId, options, storage);
  if (!key) return null;
  let raw = null;
  try {
    raw = storage.getItem(key);
  } catch (err) {
    return null;
  }
  if (!raw) {
    return null;
  }
  let parsed = null;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    return null;
  }
  const pageNumber = parsed && Number(parsed.page);
  if (!Number.isInteger(pageNumber) || pageNumber < 1) {
    return null;
  }
  return pageNumber;
}

export function clearPdfPosition(userId, resourceId, options) {
  if (!isSupportedCacheVersion(options)) return;
  const storage = storageFor(options);
  if (!storage || !hasId(userId) || !hasId(resourceId)) {
    return;
  }
  const key = keyFor(userId, resourceId, options, storage);
  if (!key) return;
  try {
    storage.removeItem(key);
  } catch (err) {}
}
