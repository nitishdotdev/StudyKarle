// Keep the structural rules scoped to guest checkout, not account sign-in.
function isPlausibleEmail(value) {
  if (typeof value !== "string" || value.length < 3 || value.length > 254 || /\s/.test(value)) return false;
  const at = value.indexOf("@");
  if (at <= 0 || value.indexOf("@", at + 1) !== -1) return false;
  const local = value.slice(0, at);
  if (Buffer.byteLength(local, "utf8") > 64 || local.startsWith(".") || local.endsWith(".") || local.includes("..")) return false;
  const labels = value.slice(at + 1).split(".");
  return labels.length >= 2 && labels.every((label) =>
    label.length > 0 && label.length <= 63 &&
    !label.startsWith("-") && !label.endsWith("-") && /^[\p{L}\p{M}\p{N}-]+$/u.test(label)
  );
}

function hasKnownPaymentEmailTypo(email) {
  return typeof email === "string" &&
    email.trim().toLowerCase().split("@").at(-1) === "gmail.cm";
}

module.exports = { isPlausibleEmail, hasKnownPaymentEmailTypo };
