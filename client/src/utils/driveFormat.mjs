const formats = {
  "application/pdf": "PDF",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "DOCX",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "PPTX",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "XLSX",
  "application/vnd.ms-excel": "XLS",
  "application/msword": "DOC",
  "application/vnd.ms-powerpoint": "PPT",
  "application/vnd.google-apps.document": "Google Docs",
  "application/vnd.google-apps.presentation": "Google Slides",
  "application/vnd.google-apps.spreadsheet": "Google Sheets",
  "text/plain": "Text",
  "text/csv": "CSV",
  "image/jpeg": "JPEG",
  "image/png": "PNG",
  "image/gif": "GIF",
  "image/webp": "WebP",
};

export function driveFormatLabel(mimeType) {
  return Object.prototype.hasOwnProperty.call(formats, mimeType) ? formats[mimeType] : "File";
}

export function drivePreviewKind(node) {
  if (["pdf", "image", "text"].includes(node.previewKind)) return node.previewKind;
  // Preserve the existing PDF view during a frontend-first rollout. Never
  // infer eligibility for any new format from its name or source MIME.
  if (node.previewKind == null && node.mimeType === "application/pdf") return "pdf";
  return "unavailable";
}
