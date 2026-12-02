// Browser-local history: keep the existing guest key and scope student history to each account.
export const RECENT_KEY = "studykarle:public-recent";
const MAX_RECENT = 8;
function historyKey(userId) {
  return userId == null ? RECENT_KEY : "studykarle:student-recent:" + encodeURIComponent(String(userId));
}
function resourceView(file) {
  return { nodeId: file.nodeId, name: file.name, kind: file.kind || "file",
    mimeType: file.mimeType, sizeBytes: file.sizeBytes, modifiedTime: file.modifiedTime, slug: file.slug };
}
export function readRecentResources(userId) {
  try {
    const items = JSON.parse(localStorage.getItem(historyKey(userId)) || "[]");
    return Array.isArray(items) ? items.filter((item) => item && typeof item.nodeId === "string" && typeof item.name === "string").slice(0, MAX_RECENT).map(resourceView) : [];
  } catch (_) {
    return [];
  }
}
export function rememberResource(file, userId) {
  if (!file || typeof file.nodeId !== "string" || typeof file.name !== "string") return readRecentResources(userId);
  const next = [resourceView(file)]
    .concat(readRecentResources(userId).filter((item) => item.nodeId !== file.nodeId))
    .slice(0, MAX_RECENT);
  try { localStorage.setItem(historyKey(userId), JSON.stringify(next)); } catch (_) {}
  return next;
}
export function clearRecentResources(userId) {
  try { localStorage.removeItem(historyKey(userId)); } catch (_) {}
}
