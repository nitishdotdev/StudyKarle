const { TextDecoder } = require("node:util");
const ApiError = require("../utils/ApiError");
const managedDocumentTypes = new Set([
  "application/msword",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.google-apps.document",
  "application/vnd.google-apps.presentation",
  "application/vnd.google-apps.spreadsheet",
]);
const DERIVATIVE_LIMIT = 8 * 1024 * 1024;

// Exact Drive MIME only. Names never make a file eligible for an original
// stream or a managed derivative. Drive metadata and ACLs are rechecked.
function isManagedDocumentSource(node) {
  return managedDocumentTypes.has(node?.mime_type);
}

const rasterLimit = 8 * 1024 * 1024;
const textLimit = 256 * 1024;
const types = new Map([
  ["application/pdf", { kind: "pdf", extensions: ["pdf"] }],
  ["image/png", { kind: "image", extensions: ["png"], limit: rasterLimit, match: b => b.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")) }],
  ["image/jpeg", { kind: "image", extensions: ["jpg", "jpeg"], limit: rasterLimit, match: b => b.subarray(0, 3).equals(Buffer.from("ffd8ff", "hex")) }],
  ["image/gif", { kind: "image", extensions: ["gif"], limit: rasterLimit, match: b => ["GIF87a", "GIF89a"].includes(b.toString("ascii", 0, 6)) }],
  ["image/webp", { kind: "image", extensions: ["webp"], limit: rasterLimit, match: b => b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP" }],
  ["text/plain", { kind: "text", extensions: ["txt", "csv"], limit: textLimit }],
  ["text/csv", { kind: "text", extensions: ["csv"], limit: textLimit }],
]);

const contradictory = new Set(["htm", "html", "xhtml", "svg", "xml", "js", "mjs", "css", "exe", "sh", "bat", "cmd", "doc", "docx", "ppt", "pptx", "xls", "xlsx", "pdf", "png", "jpeg", "jpg", "gif", "webp"]);

function previewPolicy(node) {
  const mime = node.mime_type;
  const extension = /\.([a-z0-9]+)$/i.exec(node.name || "")?.[1].toLowerCase();
  const type = types.get(mime);
  if (!type) return null;
  if (type.kind !== "pdf" && contradictory.has(extension) && !type.extensions.includes(extension)) return null;
  const size = Number(node.size_bytes);
  if (type.limit && (!Number.isSafeInteger(size) || size < 1 || size > type.limit)) return null;
  return { ...type, mime: type.kind === "text" ? "text/plain; charset=utf-8" : mime };
}

function assertSafePreviewBytes(policy, bytes) {
  if (!bytes.length || bytes.length > policy.limit ||
      (policy.kind === "image" && !policy.match(bytes))) {
    throw new ApiError(415, "This file cannot be previewed.");
  }
  if (policy.kind === "text") {
    try {
      const decoded = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      if (decoded.includes(String.fromCharCode(0))) throw new Error("Binary text");
    } catch {
      throw new ApiError(415, "This file cannot be previewed.");
    }
  }
}

module.exports = { previewPolicy, assertSafePreviewBytes, isManagedDocumentSource, DERIVATIVE_LIMIT };
