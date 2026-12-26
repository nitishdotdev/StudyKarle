const crypto = require("crypto");
const env = require("../config/env");

function hmacSha256(value, secret) {
  return crypto
    .createHmac("sha256", secret || env.jwtSecret)
    .update(String(value))
    .digest("hex");
}

// Domain separation keeps resource validators distinct from other HMAC uses.
// The original storage identifier never appears in the HTTP validator.
function resourceETag(namespace, storageId, version) {
  return '"r1-' + hmacSha256(JSON.stringify(["studykarle-resource-etag-v1", namespace, storageId, version])) + '"';
}

function sha256(value) {
  return crypto.createHash("sha256").update(String(value)).digest("hex");
}

function randomToken(bytes) {
  return crypto.randomBytes(bytes || 32).toString("hex");
}

function generateNumericOtp() {
  return crypto.randomInt(100000, 1000000).toString();
}

function timingSafeEqualHex(a, b) {
  const left = Buffer.from(String(a), "utf8");
  const right = Buffer.from(String(b), "utf8");
  if (left.length !== right.length) {
    return false;
  }
  return crypto.timingSafeEqual(left, right);
}

module.exports = {
  hmacSha256: hmacSha256,
  resourceETag: resourceETag,
  sha256: sha256,
  randomToken: randomToken,
  generateNumericOtp: generateNumericOtp,
  timingSafeEqualHex: timingSafeEqualHex,
};
