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
    if (path.startsWith("/drive/nodes/") || path.startsWith("/public/library/nodes/")) {
      const folder = folders.find((item) => item.nodeId === path.split("/").at(-1));
      return respond({ node: folder, folders: [], files: [file, { ...file, nodeId: "fixture-second", name: "A second.pdf", slug: "a-second-pdf" }], ancestors: [] });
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
    if (path === "/drive") return respond({ folders, files: [file] });
    if (path === "/drive/files/" + file.nodeId) {
      return route.fulfill({
        status: 402,
        json: { success: false, message: "Approved access is required", details: { code: "PAYMENT_REQUIRED", accessPath: "/access" } },
      });
    }
    if (path === "/users/me") {
      return respond({ user: { id: 11, role: "student", name: "Fixture Student", email: "student@example.invalid" } });
    }
    if (path.startsWith("/payments/")) return respond({ status: "none", hasAccess: false });
    return respond({ items: [] });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  return { page, writes };
}

const GUEST_DESKTOP = ["Dashboard", "Search", "Get Access", "Help & Support"];
const GUEST_MOBILE = ["Dashboard", "Search", "Get Access", "Settings"];
const STUDENT_DESKTOP = ["Dashboard", "Search", "Saved Notes", "Community Upload", "Feedback", "Help & Support", "Settings"];
const STUDENT_MOBILE = ["Dashboard", "Search", "Saved Notes", "Settings"];
const PAYMENT_WORDS = /₹|premium|unlock|payment/i;

async function navLabels(locator) {
  // Each link prints its Material Symbols icon name before the visible label.
  return (await locator.getByRole("link").allTextContents()).map((label) => label.trim().replace(/^[a-z_]+(?=[A-Z])/, ""));
}

test("guest desktop navigation is exact and browsing shows no payment prompts", async (t) => {
  const { page, writes } = await fixture(t);
  await page.goto(origin + "/explore");
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await page.getByRole("heading", { name: "Browse Resources", exact: true }).waitFor();
  assert.deepEqual(await navLabels(nav), GUEST_DESKTOP);
  assert.equal(await page.getByRole("link", { name: "My Access" }).count(), 0);
  assert.equal(await page.getByRole("link", { name: "Saved Notes" }).count(), 0);
  assert.equal(await page.getByRole("link", { name: "Community Upload" }).count(), 0);

  for (const index of [1, 2, 3, 4]) {
    await page.getByRole("link", { name: "Year " + index + " Materials" }).click();
    await page.getByRole("link", { name: new RegExp(file.name.replace(".", "\\.")) }).waitFor();
    assert.doesNotMatch(await page.getByRole("main").innerText(), PAYMENT_WORDS);
    await page.goBack();
  }
  assert.deepEqual(writes, []);

  await page.getByRole("link", { name: "Year 4 Materials" }).click();
  await page.getByRole("link", { name: new RegExp(file.name.replace(".", "\\.")) }).click();
  await page.waitForURL((url) => url.pathname === "/access/guest" && url.searchParams.get("resource") === file.nodeId);
  await page.getByRole("heading", { name: "Get StudyKarle access" }).waitFor();
  assert.equal(await page.getByLabel("Student email").count(), 0);
  await page.getByRole("button", { name: "Continue to payment · ₹9" }).click();
  await page.getByRole("heading", { name: "Pay ₹9" }).waitFor();
  await page.getByRole("button", { name: "I have paid — complete setup" }).click();
  await page.getByLabel("Full name").fill("Fixture Student");
  await page.getByLabel("Student email").fill("student@example.invalid");
  await page.getByLabel("Payment screenshot").setInputFiles({
    name: "proof.png",
    mimeType: "image/png",
    buffer: Buffer.from("synthetic screenshot"),
  });
  await page.getByRole("button", { name: "Submit for verification" }).click();
  await page.getByRole("heading", { name: "We have your payment proof" }).waitFor();
  await page.getByText("student@example.invalid", { exact: false }).waitFor();
  assert.deepEqual(writes.map(([path]) => path), ["/payments/guest/checkout", "/payments/guest/submit"]);
  assert.deepEqual(JSON.parse(writes[0][1]), { driveId: "fixture-notes" });
  assert.match(writes[1][1], /student@example\.invalid/);
  assert.match(writes[1][1], /fixture-quote/);
});

test("guest mobile navigation is exact, Settings holds Help & Support, and Community Upload requires login", async (t) => {
  const { page, writes } = await fixture(t, { mobile: true });
  await page.goto(origin + "/explore");
  const bar = page.getByRole("navigation", { name: "Mobile navigation" });
  await bar.getByRole("link", { name: "Dashboard" }).waitFor();
  assert.deepEqual(await navLabels(bar), GUEST_MOBILE);

  await bar.getByRole("link", { name: "Settings" }).click();
  await page.waitForURL((url) => url.pathname === "/settings");
  await page.getByRole("heading", { name: "Settings", exact: true }).waitFor();
  await page.getByRole("link", { name: "Help & Support" }).first().waitFor();
  assert.equal(await page.getByRole("link", { name: "Community Upload" }).count(), 0);

  await page.goto(origin + "/community-upload");
  await page.waitForURL((url) => url.pathname === "/login");
  assert.deepEqual(writes, []);
});

test("student desktop navigation is exact and My Access is absent", async (t) => {
  const { page } = await fixture(t, { student: true });
  await page.goto(origin + "/dashboard");
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await page.getByRole("heading", { name: "Browse Resources", exact: true }).waitFor();
  assert.deepEqual(await navLabels(nav), STUDENT_DESKTOP);
  assert.equal(await page.getByRole("link", { name: "My Access" }).count(), 0);
  await page.getByRole("button", { name: "Logout" }).waitFor();
  await page.getByRole("link", { name: new RegExp(file.name.replace(".", "\\.")) }).click();
  await page.waitForURL((url) => url.pathname === "/access" && url.searchParams.get("reason") === "PAYMENT_REQUIRED");
});

test("student mobile navigation is exact and Settings holds the moved entries", async (t) => {
  const { page } = await fixture(t, { student: true, mobile: true });
  await page.goto(origin + "/dashboard");
  const bar = page.getByRole("navigation", { name: "Mobile navigation" });
  await bar.getByRole("link", { name: "Dashboard" }).waitFor();
  assert.deepEqual(await navLabels(bar), STUDENT_MOBILE);

  await bar.getByRole("link", { name: "Settings" }).click();
  await page.waitForURL((url) => url.pathname === "/profile");
  const more = page.getByRole("navigation", { name: "More tools" });
  for (const label of ["Community Upload", "Feedback", "Help & Support"]) {
    await more.getByRole("link", { name: label }).waitFor();
  }
  assert.equal(await page.getByRole("link", { name: "My Access" }).count(), 0);
});

test("offline notice shows only 'You're offline' and clears when connectivity returns", async (t) => {
  const { page } = await fixture(t);
  await page.goto(origin + "/explore");
  await page.getByRole("heading", { name: "Browse Resources", exact: true }).waitFor();
  await page.context().setOffline(true);
  const notice = page.getByRole("status").filter({ hasText: "offline" });
  await notice.waitFor();
  assert.equal((await notice.innerText()).trim(), "You're offline");
  await page.context().setOffline(false);
  await notice.waitFor({ state: "detached" });
});

test("guest dashboard has no horizontal overflow at every required width", async (t) => {
  const { page } = await fixture(t);
  await page.goto(origin + "/explore");
  await page.getByRole("heading", { name: "Browse Resources", exact: true }).waitFor();
  for (const width of [320, 375, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(overflow <= 0, width + "px overflows by " + overflow + "px");
  }
});


test("guest nested folder uses the student listing order and back navigation without exposing previews", async (t) => {
  const guest = await fixture(t);
  const student = await fixture(t, { student: true });
  await guest.page.goto(origin + "/explore/f/fixture-year-1/year-1-materials?year=2");
  await student.page.goto(origin + "/drive/folder/fixture-year-1");
  for (const { page } of [guest, student]) {
    await page.getByRole("heading", { name: "Year 1 Materials", exact: true }).waitFor();
    await page.getByRole("heading", { name: "A second.pdf", exact: true }).waitFor();
    assert.deepEqual(await page.getByRole("main").getByRole("heading", { level: 4 }).allTextContents(), ["Fixture Notes.pdf", "A second.pdf"]);
  }
  const guestCard = guest.page.getByRole("link", { name: /Fixture Notes\.pdf/ });
  assert.equal(await guestCard.getAttribute("href"), "/access/guest?resource=fixture-notes");
  assert.equal(await guest.page.getByRole("link", { name: "Resource details" }).count(), 0);
  const image = guestCard.locator("img");
  await image.waitFor();
  assert.equal(new URL(await image.getAttribute("src"), origin).pathname, "/api/public/library/files/fixture-notes/thumbnail");
  await image.scrollIntoViewIfNeeded();
  await guest.page.waitForFunction(() => Array.from(document.querySelectorAll("main img")).some((img) => img.src.includes("/fixture-notes/thumbnail") && img.complete && img.naturalWidth > 0));
  await guest.page.getByRole("button", { name: "Back to parent folder" }).click();
  await guest.page.waitForURL((url) => url.pathname === "/explore");
});


test("guest and student history is below folders and clear is account scoped", async (t) => {
  for (const student of [false, true]) {
    const { page } = await fixture(t, { student });
    await page.addInitScript(({ file, student }) => {
      const ownKey = student ? "studykarle:student-recent:11" : "studykarle:public-recent";
      const otherKey = student ? "studykarle:public-recent" : "studykarle:student-recent:11";
      if (!sessionStorage.getItem("history-fixture")) {
        localStorage.setItem(ownKey, JSON.stringify([file]));
        localStorage.setItem(otherKey, JSON.stringify([{ ...file, nodeId: "other-history", name: "Other history.pdf" }]));
        sessionStorage.setItem("history-fixture", "1");
      }
    }, { file, student });
    await page.goto(origin + (student ? "/dashboard" : "/explore"));
    const main = page.getByRole("main");
    await main.getByRole("heading", { name: "Recently Viewed", exact: true }).waitFor();
    assert.equal(await main.getByRole("heading", { name: "Continue Studying", exact: true }).count(), 0);
    const headings = await main.getByRole("heading", { level: 3 }).allTextContents();
    assert.ok(headings.indexOf("Folders") >= 0);
    assert.ok(headings.indexOf("Folders") < headings.indexOf("Recently Viewed"));
    assert.equal(await main.getByText("Other history.pdf", { exact: true }).count(), 0);
    await main.getByRole("button", { name: "Clear history" }).click();
    await main.getByRole("heading", { name: "Recently Viewed", exact: true }).waitFor({ state: "detached" });
    assert.equal(await page.evaluate((student) => localStorage.getItem(student ? "studykarle:student-recent:11" : "studykarle:public-recent"), student), null);
    assert.ok(await page.evaluate((student) => localStorage.getItem(student ? "studykarle:public-recent" : "studykarle:student-recent:11"), student));
    await page.reload();
    await main.getByRole("heading", { name: "Folders", exact: true }).waitFor();
    assert.equal(await main.getByRole("heading", { name: "Recently Viewed", exact: true }).count(), 0);
    await main.getByRole("link", { name: "Year 1 Materials" }).click();
    await main.getByRole("link", { name: /Fixture Notes\.pdf/ }).click();
    await page.waitForURL((url) => student ? url.pathname === "/access" : url.pathname === "/access/guest");
    await page.goto(origin + (student ? "/dashboard" : "/explore"));
    await main.getByRole("heading", { name: "Recently Viewed", exact: true }).waitFor();
  }
});

test("AKTU study guide gives mobile readers a worked answer and links to the canonically listed subject", async (t) => {
  const { page } = await fixture(t, { mobile: true });
  await page.goto(origin + "/");
  await page.getByRole("link", { name: "AKTU Study Guide", exact: true }).click();
  await page.getByRole("heading", { name: "AKTU B.Tech Study Guide", exact: true }).waitFor();
  assert.equal(await page.title(), "AKTU B.Tech Study Guide | Notes, PYQs and Study Materials");
  assert.equal(await page.locator('link[rel="canonical"]').getAttribute("href"),
    "https://www.studykarle.me/aktu-study-guide");

  await page.getByLabel("Logical operation").waitFor();
  await page.getByRole("link", { name: "Engineering Mathematics II notes and PYQs" }).waitFor();
  await page.getByRole("heading", { name: "Engineering mini project: C study-material tracker" }).waitFor();
  const pipeline = page.getByRole("article").filter({ hasText: "Computer Organization and Architecture" });
  const answer = pipeline.getByText(/Nine cycles/);
  assert.equal(await answer.isVisible(), false);
  await pipeline.getByText("Worked answer", { exact: true }).click();
  await answer.waitFor();
  assert.equal(await pipeline.getByRole("link", { name: "Browse COA notes and questions" }).getAttribute("href"),
    "/explore/f/1Kc5mrfKnJMuySP2pLy86taQ2DOv5YdGi/coa");
  const operation = page.getByLabel("Logical operation");
  await operation.selectOption({ label: "Conjunction (P ∧ Q)" });
  const table = page.getByRole("table");
  assert.equal(await table.getByRole("columnheader", { name: "P ∧ Q" }).count(), 1);
  assert.deepEqual(await table.getByRole("cell").allTextContents(),
    ["T", "T", "T", "T", "F", "F", "F", "T", "F", "F", "F", "F"]);
  assert.equal(await page.getByRole("button", { name: "Allow analytics" }).count(), 0);
});
