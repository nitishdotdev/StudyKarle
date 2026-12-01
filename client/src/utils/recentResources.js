// Recently viewed public resources for guests. Stored per browser only; this
// never contains credentials, and browsing works even when storage is blocked.
export const RECENT_KEY = "studykarle:public-recent";
const MAX_RECENT = 8;

export function readRecentResources() {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
  } catch (_) {
    return [];
  }
}

export function rememberResource(file) {
  const next = [file]
    .concat(readRecentResources().filter((item) => item.nodeId !== file.nodeId))
    .slice(0, MAX_RECENT);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch (_) {
    /* Browsing works without storage. */
  }
  return next;
}

export function clearRecentResources() {
  try {
    localStorage.removeItem(RECENT_KEY);
  } catch (_) {
    /* Nothing to clear when storage is unavailable. */
  }
}
