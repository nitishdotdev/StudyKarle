const crypto = require("crypto");
const env = require("../config/env");

function hmacSha256(value, secret) {
  return crypto
    .createHmac("sha256", secret || env.jwtSecret)
    .update(String(value))
    .digest("hex");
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
  sha256: sha256,
  randomToken: randomToken,
  generateNumericOtp: generateNumericOtp,
  timingSafeEqualHex: timingSafeEqualHex,
};
