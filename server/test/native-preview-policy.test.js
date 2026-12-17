const test = require("node:test");
const assert = require("node:assert/strict");
const { previewPolicy, assertSafePreviewBytes } = require("../src/services/nativePreviewPolicy");
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWZkAAAAASUVORK5CYII=", "base64");
const node = (name, mime_type, size_bytes) => ({ name, mime_type, size_bytes });

test("PDF keeps its PDF type and does not inherit the new buffered limit", () => {
  assert.equal(previewPolicy(node("sample.PDF", "application/pdf", null)).kind, "pdf");
  assert.equal(previewPolicy(node("Actual PDF Without Suffix", "application/pdf", null)).kind, "pdf");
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
test("suffix-less raster is typed only after signature checks", () => {
  const jpg = Buffer.from("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwCpRRRX3p8of//Z", "base64");
  const photo = previewPolicy(node("Study chart", "image/jpeg", jpg.length));
  assert.equal(photo.mime, "image/jpeg");
  assert.doesNotThrow(() => assertSafePreviewBytes(photo, jpg));
  assert.throws(() => assertSafePreviewBytes(photo, Buffer.from("not JPEG")), { statusCode: 415 });
  assert.equal(previewPolicy(node("active.svg", "image/jpeg", 8)), null);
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
