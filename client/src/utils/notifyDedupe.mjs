// Pure helpers behind the shared notification layer (utils/notify.js).
// No DOM, React or dynaura imports, so they also run under plain `node --test`.

export const DEDUPE_WINDOW_MS = 4000;
export const MAX_NOTICE_LENGTH = 200;

// Patterns that must never reach a toast: six-digit OTP codes, payment
// references (SK- plus 16 hex characters), JWT-like values and long opaque
// tokens such as reset tokens or session identifiers.
const SENSITIVE_PATTERNS = [
  /\bSK-[0-9A-F]{16}\b/gi,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_.-]+/g,
  /\b[A-Za-z0-9_-]{32,}\b/g,
  /\b\d{6}\b/g,
];

// Creates a deduper that suppresses an identical key shown again inside
// `windowMs`. `now` is injectable so the logic can be tested without timers.
export function createDeduper(options) {
  const windowMs = (options && options.windowMs) || DEDUPE_WINDOW_MS;
  const lastShown = new Map();

  function prune(now) {
    lastShown.forEach(function (time, key) {
      if (now - time >= windowMs) lastShown.delete(key);
    });
  }

  return {
    shouldShow: function (key, now) {
      const at = typeof now === "number" ? now : Date.now();
      prune(at);
      if (lastShown.has(key)) return false;
      lastShown.set(key, at);
      return true;
    },
    // Called when a toast leaves the screen, so an identical message can show again.
    forget: function (key) {
      lastShown.delete(key);
    },
    size: function () {
      return lastShown.size;
    },
    reset: function () {
      lastShown.clear();
    },
  };
}

// Turns any value into a single short line of text that is safe to display.
// Sensitive fragments are replaced with "[redacted]" rather than dropping the
// whole message, so "Downloading 123456.pdf" still reads sensibly.
export function sanitiseNotice(value) {
  if (value === null || value === undefined) return "";
  let text = typeof value === "string" ? value : value.message || String(value);
  text = text.replace(/\s+/g, " ").trim();
  for (const pattern of SENSITIVE_PATTERNS) {
    text = text.replace(pattern, "[redacted]");
  }
  if (text.length > MAX_NOTICE_LENGTH) {
    text = text.slice(0, MAX_NOTICE_LENGTH - 1).trimEnd() + "…";
  }
  return text;
}
