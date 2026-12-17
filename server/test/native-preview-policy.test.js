const test = require("node:test");
const assert = require("node:assert/strict");
const { previewPolicy, assertSafePreviewBytes } = require("../src/services/nativePreviewPolicy");
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWZkAAAAASUVORK5CYII=", "base64");
const node = (name, mime_type, size_bytes) => ({ name, mime_type, size_bytes });

test("PDF keeps its PDF type and does not inherit the new buffered limit", () => {
  assert.equal(previewPolicy(node("sample.PDF", "application/pdf", null)).kind, "pdf");
});
test("valid raster and UTF-8 CSV are eligible with non-active content types", () => {
  const image = previewPolicy(node("fixture.png", "image/png", png.length));
  assert.equal(image.mime, "image/png");
  assert.doesNotThrow(() => assertSafePreviewBytes(image, png));
  const csv = Buffer.from("Name,Count\nSample,2\n");
  const plain = previewPolicy(node("fixture.csv", "text/csv", csv.length));
  assert.equal(plain.mime, "text/plain; charset=utf-8");
  assert.doesNotThrow(() => assertSafePreviewBytes(plain, csv));
});
test("fail closed for metadata mismatch, SVG, Office, unbounded and invalid text", () => {
  for (const fixture of [
    node("sample.png", "image/svg+xml", 100),
    node("sample.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", 100),
    node("sample.pptx", "application/vnd.openxmlformats-officedocument.presentationml.presentation", 100),
    node("sample.txt", "text/plain", null),
    node("sample.jpg", "image/jpeg", 8 * 1024 * 1024 + 1),
  ]) assert.equal(previewPolicy(fixture), null);
  assert.throws(() => assertSafePreviewBytes(previewPolicy(node("readme.txt", "text/plain", 2)), Buffer.from([0xff, 0])), { statusCode: 415 });
});
