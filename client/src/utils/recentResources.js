// Browser-local history: keep the existing guest key and scope student history to each account.
export const RECENT_KEY = "studykarle:public-recent";
const MAX_RECENT = 8;
// Enable together with the coordinated UUID API/navigation cutover.
export const UUID_CACHE_DEFAULT = false;
export const UUID_CACHE_VERSION = "uuid-v4";
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function isApplicationUuid(value) {
  return typeof value === "string" && UUID_V4.test(value) && value.length === 36;
}
function hasIdentityVersion(options) {
  return options != null && "identityVersion" in Object(options);
}
export function isSupportedCacheVersion(options) {
  return !hasIdentityVersion(options) || options.identityVersion === UUID_CACHE_VERSION;
}
export function useUuidCache(options) {
  // Public readers/writers separately reject unsupported explicit versions.
  return hasIdentityVersion(options) ? options.identityVersion === UUID_CACHE_VERSION : UUID_CACHE_DEFAULT;
}
export function discardLegacyCacheKeys(storage, matches) {
  try {
    const keys = [];
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (typeof key === "string" && matches(key)) keys.push(key);
    }
    keys.forEach((key) => { try { storage.removeItem(key); } catch (_) {} });
  } catch (_) {}
}
function storageFor(options) {
  try {
    return (options && options.storage) || (typeof localStorage !== "undefined" ? localStorage : null);
  } catch (_) { return null; }
}
export function invalidateLegacyRecentResources(storage = storageFor()) {
  discardLegacyCacheKeys(storage, (key) =>
    key === RECENT_KEY || key.startsWith("studykarle:student-recent:"));
}
function historyKey(userId, strict) {
  if (strict) return userId == null ? "studykarle:public-recent-uuid-v4" : "studykarle:student-recent-uuid-v4:" + encodeURIComponent(String(userId));
  return userId == null ? RECENT_KEY : "studykarle:student-recent:" + encodeURIComponent(String(userId));
}
function resourceView(file, strict) {
  if (strict) return { nodeId: file.nodeId.toLowerCase(), name: file.name, kind: "file",
    mimeType: typeof file.mimeType === "string" ? file.mimeType : undefined,
    sizeBytes: Number.isSafeInteger(file.sizeBytes) && file.sizeBytes >= 0 ? file.sizeBytes : undefined,
    modifiedTime: typeof file.modifiedTime === "string" ? file.modifiedTime : undefined };
  return { nodeId: file.nodeId, name: file.name, kind: file.kind || "file",
    mimeType: file.mimeType, sizeBytes: file.sizeBytes, modifiedTime: file.modifiedTime, slug: file.slug };
}
export function readRecentResources(userId, options) {
  if (!isSupportedCacheVersion(options)) return [];
  const strict = useUuidCache(options);
  const storage = storageFor(options);
  if (strict) invalidateLegacyRecentResources(storage);
  try {
    const key = historyKey(userId, strict);
    const raw = storage.getItem(key);
    const items = JSON.parse(raw || "[]");
    const clean = Array.isArray(items) ? items.filter((item) => item && typeof item.nodeId === "string" && typeof item.name === "string" && (!strict || isApplicationUuid(item.nodeId))).slice(0, MAX_RECENT).map((item) => resourceView(item, strict)) : [];
    if (strict && raw !== null && JSON.stringify(clean) !== raw) {
      try { storage.setItem(key, JSON.stringify(clean)); } catch (_) {}
    }
    return clean;
  } catch (_) {
    if (strict) { try { storage.removeItem(historyKey(userId, strict)); } catch (_) {} }
    return [];
  }
}
export function rememberResource(file, userId, options) {
  if (!isSupportedCacheVersion(options)) return [];
  const strict = useUuidCache(options);
  if (!file || typeof file.nodeId !== "string" || typeof file.name !== "string" || (strict && !isApplicationUuid(file.nodeId))) return readRecentResources(userId, options);
  const view = resourceView(file, strict);
  const next = [view]
    .concat(readRecentResources(userId, options).filter((item) => item.nodeId !== view.nodeId))
    .slice(0, MAX_RECENT);
  try { storageFor(options).setItem(historyKey(userId, strict), JSON.stringify(next)); } catch (_) {}
  return next;
}
export function clearRecentResources(userId, options) {
  if (!isSupportedCacheVersion(options)) return ;
  const storage = storageFor(options);
  const strict = useUuidCache(options);
  if (strict) invalidateLegacyRecentResources(storage);
  try { storage.removeItem(historyKey(userId, strict)); } catch (_) {}
}
