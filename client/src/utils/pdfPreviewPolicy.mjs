// Bound viewer placeholders without altering the protected preview endpoint
// or claiming complete PDF parsing/malware detection.
export const MAX_PREVIEW_PAGES = 2000;
export const PDF_OPTIONS = Object.freeze({
  withCredentials: true,
  isEvalSupported: false,
  enableXfa: false,
});
export function canRenderPdfPageCount(value) {
  return Number.isSafeInteger(value) && value > 0 && value <= MAX_PREVIEW_PAGES;
}
export function unsupportedPdfMessage(error) {
  if (error?.name === "PasswordException") return "Password-protected PDFs cannot be opened here. Contact StudyKarle support.";
  if (error?.name === "InvalidPDFException") return "This PDF cannot be opened. Contact StudyKarle support if the file should be available.";
  return null;
}
