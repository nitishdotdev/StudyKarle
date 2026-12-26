const { domainToASCII } = require("node:url");

const MAX_EMAIL_LENGTH = 254;
// Leave ordinary leading/trailing form spaces compatible with existing users,
// but bound work before trimming, lowercasing or inspecting individual labels.
const MAX_RAW_LENGTH = 320;

function normalizeEmail(email) {
  if (typeof email !== "string" || email.length > MAX_RAW_LENGTH || /[\x00-\x1f\x7f]/.test(email)) {
    return "";
  }
  const normalized = email.trim().toLowerCase();
  return normalized.length <= MAX_EMAIL_LENGTH ? normalized : "";
}

function splitEmail(email) {
  const normalized = normalizeEmail(email);
  const at = normalized.indexOf("@");
  if (at <= 0 || at === normalized.length - 1 || normalized.lastIndexOf("@") !== at) {
    return null;
  }
  const local = normalized.slice(0, at);
  const domain = normalized.slice(at + 1);
  if (Buffer.byteLength(local, "utf8") > 64 || local.startsWith(".") || local.endsWith(".") || local.includes("..")) {
    return null;
  }
  // Common dot-atom addresses, including plus aliases and existing ASCII
  // punctuation; do not reinterpret quoted or whitespace-containing input.
  if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~\p{L}\p{N}\p{M}-]+$/u.test(local)) {
    return null;
  }
  // Validate internationalized domains without rewriting stored account identities.
  if (!/^[a-z0-9.\p{L}\p{N}\p{M}-]+$/u.test(domain)) return null;
  const asciiDomain = domainToASCII(domain);
  if (!asciiDomain || Buffer.byteLength(local, "utf8") + 1 + asciiDomain.length > MAX_EMAIL_LENGTH) return null;
  const labels = asciiDomain.split(".");
  if (labels.length < 2) return null;
  for (const label of labels) {
    if (label.length === 0 || label.length > 63 || label.startsWith("-") || label.endsWith("-") ||
        !/^[a-z0-9-]+$/.test(label)) {
      return null;
    }
  }
  return { domain: asciiDomain };
}

function extractDomain(email) {
  const parts = splitEmail(email);
  return parts ? parts.domain : null;
}

function isWellFormedEmail(email) {
  return splitEmail(email) !== null;
}

module.exports = {
  normalizeEmail: normalizeEmail,
  extractDomain: extractDomain,
  isWellFormedEmail: isWellFormedEmail,
};
