const assert = require("node:assert/strict");
const { before, after, test } = require("node:test");
const { chromium } = require("playwright");

const origin = "http://127.0.0.1:4173";
const file = {
  nodeId: "fixture-notes",
  name: "Fixture Notes.pdf",
  kind: "file",
  mimeType: "application/pdf",
  slug: "fixture-notes-pdf",
};
const folders = Array.from({ length: 4 }, (_, index) => ({
  nodeId: "fixture-year-" + (index + 1),
  name: "Year " + (index + 1) + " Materials",
  kind: "folder",
  academicYear: index + 1,
  slug: "year-" + (index + 1) + "-materials",
}));
let browser;

before(async () => { browser = await chromium.launch(); });
after(async () => { if (browser) await browser.close(); });

async function fixture(t, { student = false, mobile = false } = {}) {
  const context = await browser.newContext({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 },
    serviceWorkers: "block",
  });
  t.after(() => context.close());
  const writes = [];
  await context.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin) return route.abort();
    if (!url.pathname.startsWith("/api/")) return route.continue();
    const path = url.pathname.slice(4);
    const respond = (data, status = 200) => route.fulfill({ status, json: { success: true, data } });
    if (request.method() === "POST") writes.push([path, request.postData()]);
    if (path === "/auth/me") {
      if (student) return respond({ id: 11, role: "student", name: "Fixture Student", email: "student@example.invalid" });
      return route.fulfill({ status: 401, json: { success: false, message: "Authentication required" } });
    }
    if (path === "/public/library") {
      return respond({ node: { name: "Academic library" }, folders, files: [], ancestors: [] });
    }
    if (path.startsWith("/public/library/nodes/")) {
      const folder = folders.find((item) => item.nodeId === path.split("/").at(-1));
      return respond({ node: folder, folders: [], files: [file], ancestors: [] });
    }
    if (path.endsWith("/thumbnail")) {
      return route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>' });
    }
    if (path === "/csrf-token") return respond({ csrfToken: "test-token" });
    if (path === "/community-submissions") return respond({ id: 1, status: "pending" }, 201);
    if (path === "/payments/guest/checkout") {
      return respond({ amountRupees: 9, upiId: "fixture@upi", payeeName: "Fixture Payee", paymentReference: "SK-FIXTURE", checkoutToken: "fixture-quote" });
    }
    if (path === "/payments/guest/submit") return respond({ status: "pending" }, 201);
    if (path === "/drive") return respond({ folders: [], files: [file] });
    if (path === "/drive/files/" + file.nodeId) {
      return route.fulfill({
        status: 402,
        json: { success: false, message: "Approved access is required", details: { code: "PAYMENT_REQUIRED", accessPath: "/access" } },
      });
    }
    if (path.startsWith("/payments/")) return respond({ status: "none", hasAccess: false });
    return respond({ items: [] });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  return { page, writes };
}

test("guest browses all years without payment prompts and starts checkout only when opening a file", async (t) => {
  const { page, writes } = await fixture(t);
  await page.goto(origin + "/explore");
  const nav = page.getByRole("navigation", { name: "Public resource navigation" });
  await nav.getByRole("link", { name: "Browse Resources" }).waitFor();

  for (const index of [1, 2, 3, 4]) {
    await nav.getByRole("link", { name: "Year " + index, exact: true }).click();
    await page.getByRole("link", { name: "Year " + index + " Materials" }).waitFor();
    assert.doesNotMatch(await page.getByRole("main").innerText(), /₹|premium|unlock|payment/i);
  }
  await page.getByRole("link", { name: "Year 4 Materials" }).click();
  await page.getByRole("button", { name: file.name }).waitFor();
  assert.doesNotMatch(await page.getByRole("main").innerText(), /₹|premium|unlock|payment/i);
  assert.deepEqual(writes, []);
  await page.getByRole("button", { name: file.name }).click();
  await page.waitForURL((url) => url.pathname === "/access/guest" && url.searchParams.get("resource") === file.nodeId);
  await page.getByRole("heading", { name: "Get StudyKarle access" }).waitFor();
  await page.getByText("₹9 · Fixture Payee", { exact: true }).waitFor();
  assert.equal(await page.getByLabel("Student email").count(), 0);
  await page.getByRole("button", { name: "I’ve paid" }).click();
  await page.getByLabel("Full name").fill("Fixture Student");
  await page.getByLabel("Student email").fill("student@example.invalid");
  await page.getByLabel("Payment screenshot").setInputFiles({
    name: "proof.png",
    mimeType: "image/png",
    buffer: Buffer.from("synthetic screenshot"),
  });
  await page.getByRole("button", { name: "Submit payment details" }).click();
  await page.getByText(/Your payment details have been submitted successfully/).waitFor();
  assert.deepEqual(writes.map(([path]) => path), ["/payments/guest/checkout", "/payments/guest/submit"]);
  assert.deepEqual(JSON.parse(writes[0][1]), { driveId: "fixture-notes" });
  assert.match(writes[1][1], /student@example\.invalid/);
  assert.match(writes[1][1], /fixture-quote/);
});

test("guest can submit private notes from the public mobile navigation", async (t) => {
  const { page, writes } = await fixture(t, { mobile: true });
  await page.goto(origin + "/explore");
  await page.getByText("Menu", { exact: true }).click();
  await page.getByRole("link", { name: "Community Upload" }).click();
  await page.getByRole("heading", { name: "Community Upload" }).waitFor();
  await page.getByLabel("Notes title").fill("Synthetic study notes");
  await page.getByLabel("File", { exact: true }).setInputFiles({
    name: "notes.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-fixture"),
  });
  await page.getByRole("button", { name: "Submit for review" }).click();
  await page.getByText("Your notes were submitted for review.").waitFor();
  assert.deepEqual(writes.map(([path]) => path), ["/community-submissions"]);
  assert.match(writes[0][1], /Synthetic study notes/);
});

test("student sidebar uses the final entries and a protected-file 402 opens My Access", async (t) => {
  const { page } = await fixture(t, { student: true });
  await page.goto(origin + "/dashboard");
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await nav.getByRole("link", { name: "Browse Resources" }).waitFor();
  const labels = (await nav.getByRole("link").allTextContents()).map((label) => label.trim());
  for (const label of ["Browse Resources", "Search", "Saved Notes", "Community Upload", "Feedback", "My Access", "Settings"]) {
    assert.ok(labels.some((entry) => entry.endsWith(label)), label);
  }
  assert.equal(labels.length, 7);
  await page.getByRole("button", { name: "Logout" }).waitFor();
  await page.getByRole("link", { name: new RegExp(file.name.replace(".", "\\.")) }).click();
  await page.waitForURL((url) => url.pathname === "/access" && url.searchParams.get("reason") === "PAYMENT_REQUIRED");
});
