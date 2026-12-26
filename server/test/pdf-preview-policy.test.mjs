import test from "node:test";
import assert from "node:assert/strict";
import { MAX_PREVIEW_PAGES, PDF_OPTIONS, canRenderPdfPageCount, unsupportedPdfMessage } from "../../client/src/utils/pdfPreviewPolicy.mjs";
test("ordinary PDF page counts are accepted and viewer placeholder allocation is bounded", () => {
  assert.equal(canRenderPdfPageCount(1), true);
  assert.equal(canRenderPdfPageCount(250), true);
  assert.equal(canRenderPdfPageCount(MAX_PREVIEW_PAGES), true);
  for (const invalid of [0, -1, 1.5, Infinity, "2", null, MAX_PREVIEW_PAGES + 1]) {
    assert.equal(canRenderPdfPageCount(invalid), false);
  }
});
test("viewer evaluator/XFA options and unsupported document messages are explicit", () => {
  assert.equal(PDF_OPTIONS.withCredentials, true);
  assert.equal(PDF_OPTIONS.isEvalSupported, false);
  assert.equal(PDF_OPTIONS.enableXfa, false);
  assert.match(unsupportedPdfMessage({ name: "PasswordException" }), /password-protected/i);
  assert.match(unsupportedPdfMessage({ name: "InvalidPDFException" }), /cannot be opened/i);
  assert.equal(unsupportedPdfMessage({ name: "network" }), null);
});
