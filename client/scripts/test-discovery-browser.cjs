const assert = require("node:assert/strict");
const { before, after, test } = require("node:test");
const fs = require("node:fs/promises");
const { createHash } = require("node:crypto");
// Stable synthetic UUIDs: only fixture labels pass through this helper.
function fixtureId(label) {
  const hex = createHash("sha256").update("studykarle-browser:" + label).digest("hex");
  return hex.slice(0,8) + "-" + hex.slice(8,12) + "-4" + hex.slice(13,16) + "-8" + hex.slice(17,20) + "-" + hex.slice(20,32);
}
const path = require("node:path");
const playwright = require("playwright");

const engine = process.env.STUDYKARLE_BROWSER || "chromium";
if (!["chromium", "firefox", "webkit"].includes(engine)) throw new Error("Unsupported test browser: " + engine);
const evidenceDir = process.env.STUDYKARLE_BROWSER_EVIDENCE_DIR;

async function captureEvidence(page, label) {
  if (!evidenceDir) return;
  // This harness only captures mocked, local application data.
  if (!["127.0.0.1", "localhost", "[::1]"].includes(new URL(page.url()).hostname)) {
    throw new Error("Evidence capture is restricted to loopback");
  }
  const dir = path.join(evidenceDir, engine);
  await fs.mkdir(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, label + ".png"), fullPage: true, animations: "disabled" });
  const timing = await page.evaluate(() => {
    const entry = performance.getEntriesByType("navigation")[0];
    return {
      viewport: { width: innerWidth, height: innerHeight },
      navigation: entry ? {
        domContentLoadedMs: entry.domContentLoadedEventEnd,
        loadEventMs: entry.loadEventEnd,
      } : null,
      resources: performance.getEntriesByType("resource").length,
    };
  });
  await fs.writeFile(path.join(dir, label + ".json"), JSON.stringify(timing, null, 2) + "\n");
}

const origin = process.env.STUDYKARLE_TEST_ORIGIN || "http://127.0.0.1:4173";
const file = {
  nodeId: fixtureId("fixture-notes"),
  name: "Fixture Notes.pdf",
  kind: "file",
  mimeType: "application/pdf",
  slug: "fixture-notes-pdf",
};
const folders = Array.from({ length: 4 }, (_, index) => ({
  nodeId: fixtureId("fixture-year-" + (index + 1)),
  name: "Year " + (index + 1) + " Materials",
  kind: "folder",
  academicYear: index + 1,
  slug: "year-" + (index + 1) + "-materials",
}));
let browser;

before(async () => {
  browser = await playwright[engine].launch(engine === "chromium" && process.env.STUDYKARLE_CHROMIUM_PATH
    ? { executablePath: process.env.STUDYKARLE_CHROMIUM_PATH } : {});
});
after(async () => { if (browser) await browser.close(); });

async function fixture(t, { student = false, mobile = false, yearTwo, resource, rootMode, authGate, viewerRole, thumbnailFixture = false, listThumbnails = false, formatFixture, nativeStaticRequests = false } = {}) {
  const context = await browser.newContext({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 },
    serviceWorkers: "block",
  });
  t.after(() => context.close());
  const writes = [];
  let rootRequests = 0;
  // Keep external traffic blocked and API fixtures mocked; optionally let local
  // static assets use the native browser network path without route.continue().
  const routePattern = nativeStaticRequests
    ? (url) => url.origin !== origin || url.pathname.startsWith("/api/")
    : "**/*";
  await context.route(routePattern, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin) return route.abort();
    if (!url.pathname.startsWith("/api/")) return route.continue();
    const path = url.pathname.slice(4);
    const respond = (data, status = 200) => route.fulfill({ status, json: { success: true, data } });
    if (request.method() === "POST") writes.push([path, request.postData()]);
    if (path === "/auth/me") {
      if (authGate) await authGate;
      if (viewerRole === "admin") return respond({ id: 12, role: "admin", name: "Fixture Admin", email: "admin@example.invalid" });
      if (student || viewerRole === "student") return respond({ id: 11, role: "student", name: "Fixture Student", email: "student@example.invalid" });
      return route.fulfill({ status: 401, json: { success: false, message: "Authentication required" } });
    }
    if (path === "/public/library") {
      rootRequests += 1;
      if (rootMode === "retry" && rootRequests === 1) return respond(null, 500);
      if (rootMode === "empty") return respond({ folders: [], files: [] });
      if (rootMode === "broken-thumbnail") return respond({ folders, files: [{ ...file, hasCdnThumbnail: true }] });
      if (rootMode === "owner-thumbnail") return respond({ folders: [], files: [{ ...file, hasGuestThumbnail: true }, { ...file, nodeId: fixtureId("unapproved"), name: "Unapproved.pdf" }] });
      return respond({ node: { nodeId: fixtureId("root"), name: "Academic library", kind: "folder" }, folders: yearTwo ? [yearTwo.node] : folders, files: [], ancestors: [] });
    }
    if (path === "/public/library/nodes/" + yearTwo?.node.nodeId) {
      return respond(yearTwo);
    }
    if (path.startsWith("/drive/nodes/") || path.startsWith("/public/library/nodes/")) {
      const folder = folders.find((item) => item.nodeId === path.split("/").at(-1));
      if (thumbnailFixture) return respond({
        node: folder, folders: [], ancestors: [],
        files: Array.from({ length: 18 }, (_, i) => ({ ...file, nodeId: fixtureId("thumb-fixture-" + i), name: "Thumb " + i + ".pdf" })),
      });
      return respond({ node: folder, folders: [], files: [file, { ...file, nodeId: fixtureId("fixture-second"), name: "A second.pdf", slug: "a-second-pdf" }], ancestors: [] });
    }
    if (resource && path === "/public/library/files/" + resource.node.nodeId) {
      return respond(resource);
    }
    if (listThumbnails && path === "/search") {
      const items = Array.from({ length: 20 }, (_, i) => ({
        title: "Private result " + i + ".pdf", nodeId: fixtureId("list-" + i), source: "drive", kind: "file",
        canPreview: i !== 1, hasPrivateThumbnail: i > 0,
      }));
      return route.fulfill({ status: 200, json: { success: true, data: items, meta: { total: items.length, totalPages: 1 } } });
    }
    if (listThumbnails && path === "/saved") return respond({ notes: [], files: [
      { driveId: fixtureId("saved-private"), name: "Saved private.pdf", canPreview: true, hasPrivateThumbnail: true },
      { driveId: fixtureId("saved-unenrolled"), name: "Saved unenrolled.pdf", canPreview: true, hasPrivateThumbnail: false },
    ] });
    if (path.endsWith("/thumbnail")) {
      if (thumbnailFixture && path.includes(fixtureId("thumb-fixture-16"))) return respond(null, 402);
      if (thumbnailFixture || (listThumbnails && path.endsWith("/" + fixtureId("saved-private") + "/thumbnail"))) return route.fulfill({
        contentType: "image/webp",
        body: Buffer.from("UklGRiQAAABXRUJQVlA4TBcAAAAvn8APAAdQyMJ0rf9hABLC//1SRP9TfwA=", "base64"),
      });
      if (rootMode === "broken-thumbnail") return route.abort();
      return route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>' });
    }
    if (path === "/csrf-token") return respond({ csrfToken: "test-token" });
    if (path === "/auth/setup-password") return respond({ message: "Password set. You can now sign in." });
    if (path === "/community-submissions") return respond({ id: 1, status: "pending" }, 201);
    if (path === "/payments/guest/checkout") {
      return respond({ amountRupees: 9, upiId: "fixture@upi", payeeName: "Fixture Payee", paymentReference: "SK-FIXTURE", resourceId: file.nodeId, checkoutToken: "fixture-quote" });
    }
    if (path === "/payments/guest/submit") return respond({ status: "pending" }, 201);
    if (path === "/saved") return respond({ notes: [], files: [] });
    if (path === "/drive") return respond({ folders, files: [file] });
    if (formatFixture && path === "/drive/files/" + formatFixture.node.nodeId) {
      return respond({node: formatFixture.node, access: {protected:true,canPreview:true}});
    }
    if (formatFixture && path === "/drive/files/" + formatFixture.node.nodeId + "/preview") {
      formatFixture.requests++;
      return route.fulfill({ contentType: formatFixture.type, body: formatFixture.bytes });
    }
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

test("Vercel performance tracking stays off on public, sign-in and checkout pages", async (t) => {
  const { page } = await fixture(t, { mobile: true });
  await page.addInitScript(() => localStorage.setItem("studykarle-analytics", "allow"));
  const attempted = [];
  page.on("request", (request) => {
    if (/speed-insights\/|\.vitals\.vercel-insights\.com/i.test(request.url())) attempted.push(request.url());
  });
  await page.goto(origin + "/");
  await page.getByRole("button", { name: "Toggle menu" }).click();
  await page.getByRole("link", { name: "Login / Signup", exact: true }).click();
  await page.waitForURL(origin + "/login");
  await page.goto(origin + "/access/guest?resource=" + file.nodeId);
  await page.waitForLoadState("networkidle");
  assert.deepEqual(attempted, []);
  assert.equal(await page.locator('script[src*="speed-insights"]').count(), 0);
});

test("the mobile setup link clears the fragment and sets a password without an OTP", async (t) => {
  const { page, writes } = await fixture(t, { mobile: true });
  const token = "a".repeat(64);
  const path = "/auth/setup-password";
  const seen = [];
  page.on("request", (request) => seen.push(request.url()));
  await page.goto(origin + path + "#token=" + token);
  await page.getByRole("heading", { name: "Set up your StudyKarle password" }).waitFor();
  assert.equal(page.url(), origin + path);
  assert.equal(writes.length, 0);
  assert.equal(await page.getByLabel(/OTP|verification code/i).count(), 0);
  await page.getByLabel(/^New password/).fill("FixturePassword42");
  await page.getByLabel(/^Confirm password/).fill("FixturePassword42");
  await page.getByRole("button", { name: "Set password" }).click();
  await page.getByRole("link", { name: "Sign in", exact: true }).waitFor();
  assert.equal(writes.length, 1);
  assert.equal(writes[0][0], path);
  assert.equal(JSON.parse(writes[0][1]).token, token);
  assert.ok(seen.every((url) => !url.includes(token)));
});

test("the public dashboard links to Year 2 and client navigation applies the catalog metadata", async (t) => {
  const site = "https://www.studykarle.me";
  const node = { ...folders[1], nodeId: folders[1].nodeId, name: "Year 2", slug: "year-2" };
  const path = "/explore/f/" + node.nodeId + "/" + node.slug;
  const canonical = site + path;
  const heading = "AKTU B.Tech 2nd Year Notes, PYQs & Study Materials";
  const description = "Browse notes and question papers for AKTU B.Tech Semesters 3 and 4.";
  const breadcrumb = { "@type": "BreadcrumbList", "@id": canonical + "#breadcrumbs" };
  const semesters = [3, 4].map((number) => ({
    ...node, nodeId: fixtureId("fixture-sem-" + number), name: "Semester " + number, slug: "sem-" + number,
  }));
  const fallback = await browser.newContext({ javaScriptEnabled: false });
  t.after(() => fallback.close());
  const staticPage = await fallback.newPage();
  await staticPage.goto(origin + "/explore/index.html");
  const { academicDiscoveryLinks } = await import("../src/content/academic-collections.mjs");
  for (const { label, path: collectionPath } of academicDiscoveryLinks) {
    assert.equal(await staticPage.getByRole("link", { name: label, exact: true }).getAttribute("href"), collectionPath);
  }

  const seo = { path, title: heading + " | StudyKarle", description, heading, answer: description, pageType: "CollectionPage", extraGraph: [breadcrumb], noindex: false };
  const { page } = await fixture(t, { yearTwo: { node, seo, ancestors: [], folders: semesters, files: [] } });
  await page.goto(origin + "/explore");
  for (const { label, path: collectionPath } of academicDiscoveryLinks) {
    assert.equal(await page.getByRole("link", { name: label, exact: true }).getAttribute("href"), collectionPath);
  }
  await page.getByRole("link", { name: /^Year 2/ }).click();
  await page.getByRole("heading", { level: 1, name: heading }).waitFor();
  const breadcrumbLink = page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: "Library" });
  assert.equal(await breadcrumbLink.evaluate((link) => getComputedStyle(link).color), "rgb(71, 85, 105)");
  assert.equal(await page.getByRole("heading", { level: 1 }).count(), 1);
  assert.equal(await page.title(), seo.title);
  assert.equal(await page.locator('link[rel="canonical"]').getAttribute("href"), canonical);
  assert.equal(await page.locator('meta[name="robots"]').getAttribute("content"), "index, follow, max-image-preview:large");
  assert.equal(await page.locator('meta[name="description"]').getAttribute("content"), description);
  assert.equal(await page.locator('meta[property="og:title"]').getAttribute("content"), seo.title);
  assert.equal(await page.locator('meta[name="twitter:description"]').getAttribute("content"), description);
  const schema = JSON.parse(await page.locator("#studykarle-schema").textContent());
  const collection = schema["@graph"].find((entry) => entry["@type"] === "CollectionPage");
  assert.equal(collection.url, canonical);
  assert.deepEqual(collection.breadcrumb, { "@id": breadcrumb["@id"] });
  for (const semester of semesters) {
    assert.equal(await page.getByRole("link", { name: new RegExp(semester.name) }).getAttribute("href"),
      "/explore/f/" + semester.nodeId + "/" + semester.slug);
  }
});

test("subject finder filters reserve space until the script loads", async (t) => {
  const { page } = await fixture(t, { mobile: true });
  const script = origin + "/subject-code-finder.js";
  // Load the script manually after measuring the static results.
  await page.route(script, route => route.abort(), { times: 1 });
  await page.goto(origin + "/tools/aktu-subject-code-finder/index.html");
  const results = page.locator("#finder-results");
  assert.equal(await page.locator("#finder-filter").isVisible(), false);
  assert.equal(await results.locator("[data-code]:visible").count(), 104);
  const before = await results.boundingBox();
  await page.addScriptTag({ url: script });
  await page.getByRole("searchbox").waitFor();
  assert.equal((await results.boundingBox()).y, before.y);
});

test("catalog opens the standalone Finder, where lab filtering stays on the device", async (t) => {
  const { page, writes } = await fixture(t, { mobile: true });
  const { subjectCodeFinderPath } = await import("../src/content/academic-collections.mjs");
  const finder = origin + subjectCodeFinderPath;
  // Vercel rewrites this standalone URL to the generated document. Model that
  // rewrite in Vite preview rather than relying on its SPA fallback.
  const html = await page.request.get(finder + "/index.html");
  assert.ok(html.ok());
  const body = await html.text();
  await page.route(finder, route => route.fulfill({ contentType: "text/html", body }));
  await page.goto(origin + "/explore");
  const navigation = page.waitForRequest(request => request.url() === finder && request.isNavigationRequest());
  await page.getByRole("link", { name: "Find your AKTU theory or lab code" }).click();
  await navigation;
  await page.getByRole("heading", { level: 1, name: "AKTU Subject Code Finder" }).waitFor();
  const input = page.getByRole("searchbox", { name: "Filter by code or subject" });
  await input.waitFor();
  assert.equal(await page.locator("[data-code]:visible").count(), 104);
  const requests = [];
  page.on("request", request => requests.push(request.resourceType()));
  for (const [term, title] of [
    ["BCS-302", "Computer Organization and Architecture"],
    ["COA lab", "Computer Organization and Architecture Lab"],
    ["KCS403", "Microprocessor"],
    ["BCS403", "Object Oriented Programming with Java"],
    ["AAS251", "Applied Physics Lab"],
    ["AEE 151A", "Electrical Engineering Lab"],
    ["AAI201", "Introduction to AI & Prompt Engineering"],
    ["ACE251E", "Computer-Aided Engineering Drawing Lab"],
    ["AID251", "Innovation & Design Thinking Lab"],
  ]) {
    await input.fill(term);
    assert.deepEqual(await page.locator("[data-subject]:visible h3").allTextContents(), [title]);
    assert.equal(await page.locator("[data-code]:visible").count(), 1);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  }
  await input.fill("AAS251");
  const source = await page.locator("[data-code]:visible a").getAttribute("href");
  assert.equal(new URL(source).hostname, "fms.aktu.ac.in");
  assert.equal(new URL(source).hash, "#page=5");
  await input.fill("ASS251");
  assert.equal(await page.locator("[data-code]:visible").count(), 0);
  assert.equal(page.url(), finder);
  assert.deepEqual(requests, []);
  assert.deepEqual(writes, []);
});

test("an authenticated dashboard is noindex and has no canonical", async (t) => {
  const { page } = await fixture(t, { student: true });
  await page.goto(origin + "/dashboard");
  await page.getByRole("heading", { name: "Browse Resources", exact: true }).waitFor();
  assert.equal(await page.locator('meta[name="robots"]').getAttribute("content"), "noindex, nofollow");
  assert.equal(await page.locator('link[rel="canonical"]').count(), 0);
});

test("the guest folder keeps its server heading and introduction while catalog data loads", async (t) => {
  const node = { ...folders[1], name: "Year 2" };
  const path = "/explore/f/" + node.nodeId + "/" + node.slug;
  const heading = "Year 2 study resources";
  const answer = "Browse notes and exam papers by semester.";
  const yearTwo = { node, ancestors: [], folders: [], files: [], seo: { path, heading, answer } };
  const { page } = await fixture(t, { yearTwo });
  const html = await page.request.get(origin + "/explore/index.html").then((response) => response.text());
  const seeded = html.replace('<div id="root">', `<div id="root" data-catalog-path="${path}" data-catalog-heading="${heading}" data-catalog-answer="${answer}">`);
  await page.route(origin + path, (route) => route.fulfill({ contentType: "text/html", body: seeded }));
  let releaseListing;
  const listingDelayed = new Promise((resolve) => { releaseListing = resolve; });
  t.after(releaseListing);
  await page.route("**/api/public/library/nodes/" + node.nodeId, async (route) => {
    await listingDelayed;
    await route.fallback();
  });

  await page.goto(origin + path);
  await page.getByRole("navigation", { name: "Main navigation" }).waitFor();
  await page.getByRole("heading", { level: 1, name: heading, exact: true }).waitFor();
  await page.getByText(answer, { exact: true }).waitFor();
  releaseListing();
  await page.getByText("This folder is empty", { exact: true }).waitFor();
});

test("catalog fallback remains visible until the application stylesheet is ready", async (t) => {
  const context = await browser.newContext();
  t.after(() => context.close());
  const page = await context.newPage();
  let releaseStyles;
  const stylesDelayed = new Promise((resolve) => { releaseStyles = resolve; });
  t.after(releaseStyles);
  await page.route("**/stylesheet-wait-check", (route) => route.fulfill({
    contentType: "text/html",
    body: '<!doctype html><h1 id="catalog-fallback">Server catalog</h1><script type="module" src="/resource-app-v2.js"></script>',
  }));
  await page.route("**/assets/*.css", async (route) => {
    await stylesDelayed;
    await route.fulfill({ contentType: "text/css", body: "h1 { font-size: 1.5rem; }" });
  });
  await page.route("**/assets/*.js", (route) => route.fulfill({
    contentType: "text/javascript",
    body: 'document.querySelector("#catalog-fallback").textContent = "Application catalog";',
  }));

  const entry = page.waitForResponse((response) => new URL(response.url()).pathname.match(/^\/assets\/.*\.js$/));
  await page.goto(origin + "/stylesheet-wait-check", { waitUntil: "commit" });
  const preload = await entry;
  await preload.finished();
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await page.locator("#catalog-fallback").textContent(), "Server catalog");
  releaseStyles();
  await page.getByRole("heading", { name: "Application catalog" }).waitFor();
});

test("the public question bank shows its unit guide without opening the protected file", async (t) => {
  const path = "/resource/" + file.nodeId + "/" + file.slug;
  const heading = "COA Question Bank";
  const topics = ["Unit 1: System buses.", "Unit 5: I/O and DMA."];
  const { page, writes } = await fixture(t, {
    mobile: true,
    resource: {
      node: file, ancestors: [],
      seo: { path, heading, title: heading + " | StudyKarle", description: "COA revision guide",
        fileSummary: { intro: "Study the topics before opening the file.", topics },
        accessNotice: "Protected files require approved StudyKarle access." },
    },
  });
  await page.goto(origin + path);
  await page.getByRole("heading", { name: heading, exact: true }).waitFor();
  await page.getByRole("heading", { name: "What’s inside" }).waitFor();
  for (const topic of topics) await page.getByText(topic, { exact: true }).waitFor();
  const open = page.getByRole("link", { name: "Open File", exact: true });
  assert.equal(await open.getAttribute("href"), "/access/guest?resource=" + file.nodeId);
  await open.click();
  await page.getByRole("heading", { name: "Get StudyKarle access" }).waitFor();
  assert.deepEqual(writes, []);
});

test("reviewed file guides keep the mobile access action above topics and link only to catalog pages", async (t) => {
  const path = "/resource/" + file.nodeId + "/" + file.slug;
  const related = "/explore/f/" + fixtureId("fixture-unit") + "/notes";
  const { page, writes } = await fixture(t, { mobile: true, resource: { node: file, ancestors: [],
    seo: { path, heading: file.name, title: file.name + " | StudyKarle", description: "Example",
      fileSummary: { intro: "Fixture revision material.", topics: ["Bus connections.", "Addressing modes."] },
      studySections: [{ heading: "Continue with COA", links: [{ path: related, label: "Unit notes" }] }],
      accessNotice: "Protected files require approved StudyKarle access." } } });
  await page.goto(origin + path);
  const open = page.getByRole("link", { name: "Open File", exact: true });
  const topics = page.getByRole("heading", { name: "What’s inside" });
  await topics.waitFor();
  assert.ok((await open.boundingBox()).y < (await topics.boundingBox()).y);
  assert.equal(await open.getAttribute("href"), "/access/guest?resource=" + file.nodeId);
  assert.equal(await page.getByRole("link", { name: "Unit notes", exact: true }).getAttribute("href"), related);
  assert.deepEqual(writes, []);
});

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
  await captureEvidence(page, "guest-library-desktop");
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
  await page.getByLabel("Student email").fill("student@gmail.cm");
  await page.getByLabel("Payment screenshot").setInputFiles({
    name: "proof.png",
    mimeType: "image/png",
    buffer: Buffer.from("synthetic screenshot"),
  });
  const submit = page.getByRole("button", { name: "Submit for verification" });
  await submit.click();
  await page.getByText(/did you mean gmail\.com/i).waitFor();
  assert.equal(await page.getByLabel("Student email").inputValue(), "student@gmail.cm");
  assert.deepEqual(writes.map(([path]) => path), ["/payments/guest/checkout"]);
  await page.getByLabel("Student email").fill("student@example.invalid");
  await submit.click();
  await page.getByRole("heading", { name: "We have your payment proof" }).waitFor();
  await page.getByText("student@example.invalid", { exact: false }).waitFor();
  assert.deepEqual(writes.map(([path]) => path), ["/payments/guest/checkout", "/payments/guest/submit"]);
  assert.deepEqual(JSON.parse(writes[0][1]), { driveId: fixtureId("fixture-notes") });
  assert.match(writes[1][1], /student@example\.invalid/);
  assert.match(writes[1][1], /fixture-quote/);
});

test("UPI checkout copies exact values, recovers from failure and prevents repeated setup", async (t) => {
  const { page } = await fixture(t, { student: true, mobile: true });
  const paymentReference = "SK-0123456789ABCDEF";
  const upiId = "long-payment-address-for-narrow-screens@invalid";
  const data = { amountRupees: 9, paymentReference, upiId, payeeName: "Fixture Payee" };
  let previews = 0;
  let setups = 0;
  let finish;
  const pending = new Promise(resolve => { finish = resolve; });
  t.after(() => finish());
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async value => { window.lastCopy = value; } },
      configurable: true,
    });
  });
  await page.route("**/api/payments/offer", route =>
    route.fulfill({ json: { success: true, data: { available: true, amountRupees: 9 } } }));
  await page.route("**/api/payments/checkout", async route => {
    if (route.request().method() === "POST") {
      setups++;
      assert.equal(route.request().postDataJSON().paymentReference, paymentReference);
      await pending;
    } else if (++previews === 1) {
      return route.fulfill({ status: 503, json: { message: "Checkout offline" } });
    }
    return route.fulfill({ json: { success: true, data } });
  });
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto(origin + "/access?reason=PAYMENT_REQUIRED");
  const start = page.getByRole("button", { name: "Continue to payment · ₹9" });
  await start.click();
  await page.getByText("Checkout offline").waitFor();
  await start.click();
  await page.getByRole("heading", { name: "Pay ₹9" }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  for (const [label, value] of [["UPI ID", upiId], ["Payment note", paymentReference]]) {
    const copy = page.getByRole("button", { name: "Copy " + label });
    await copy.focus();
    await page.keyboard.press("Enter");
    await page.getByText(label + " copied").waitFor({ state: "attached" });
    assert.equal(await page.evaluate(() => window.lastCopy), value);
  }
  await page.evaluate(() => { navigator.clipboard.writeText = async () => { throw new Error("Denied"); }; });
  await page.getByRole("button", { name: "Copy UPI ID" }).click();
  await page.getByText(/copy it manually/).waitFor();
  const problems = page.getByRole("button", { name: "Payment problems?" });
  await problems.focus();
  await page.keyboard.press("Space");
  assert.equal(await problems.getAttribute("aria-expanded"), "true");
  await page.getByText(/Money deducted/).waitFor();
  const setup = page.getByRole("button", { name: "I have paid — complete setup" });
  await setup.click();
  assert.equal(await setup.isDisabled(), true);
  await setup.evaluate(button => button.click());
  finish();
  await page.getByRole("heading", { name: "Upload payment proof" }).waitFor();
  assert.equal(setups, 1);
});

test("semester offer preserves status, availability and entitlement decisions", async (t) => {
  const { page, writes } = await fixture(t, { student: true, mobile: true });
  let offer = { amountRupees: 9, available: true, accessEndsAt: "2027-01-31T18:29:59Z" };
  await page.route("**/api/payments/offer", route =>
    route.fulfill({ json: { success: true, data: offer } }));
  await page.route("**/api/payments/checkout", route =>
    route.fulfill({ json: { success: true, data: { submitted: true, paymentReference: "SK-FIXTURE" } } }));
  const visit = () => page.goto(origin + "/access?reason=PAYMENT_REQUIRED");
  const action = page.getByRole("button", { name: "Continue to payment · ₹9" });
  for (const [status, message] of [
    ["none", /Pay ₹9 once/],
    ["expired", /previous semester access has ended/],
    ["rejected", /payment was not approved/],
    ["revoked", /administrator removed your semester access/],
  ]) {
    offer.status = status;
    await visit();
    await page.getByText(message).waitFor();
    await page.getByText("Access until 31 January 2027").waitFor();
    await action.waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  }
  offer = { available: false, unavailableReason: "Checkout offline" };
  await visit();
  await page.getByText("Checkout offline").waitFor();
  assert.equal(await action.count(), 0);
  offer = { status: "pending" };
  await visit();
  await page.getByRole("heading", { name: "We have your payment proof" }).waitFor();
  assert.equal(await action.count(), 0);
  offer = { hasAccess: true };
  await visit();
  await page.waitForURL(origin + "/dashboard");
  assert.deepEqual(writes, []);
});

for (const student of [false, true]) {
  for (const mobile of [false, true]) {
    test(`payment disclosure precedes payment for ${student ? "student" : "guest"} on ${mobile ? "mobile" : "desktop"}`, async (t) => {
      const { page, writes } = await fixture(t, { student, mobile });
      await page.route("**/api/payments/offer", route => route.fulfill({
        json: { success: true, data: { status: "none", available: true, hasAccess: false } },
      }));
      let checkoutRequests = 0;
      await page.route("**/api/payments/" + (student ? "checkout" : "guest/checkout"), route => {
        checkoutRequests += 1;
        return route.fulfill({
          json: { success: true, data: { amountRupees: 9, upiId: "fixture@upi", payeeName: "Fixture Payee",
            paymentReference: "SK-FIXTURE", resourceId: file.nodeId, upiUri: "upi://pay?pa=fixture@upi", checkoutToken: "fixture-quote",
            ...(mobile ? { qrDataUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dUAAAAASUVORK5CYII=" } : {}) } },
        });
      });
      await page.goto(origin + (student ? "/access" : "/access/guest?resource=" + file.nodeId));
      const disclosure = page.getByRole("region", { name: "Important information" });
      const payment = page.getByRole("button", { name: "Continue to payment · ₹9" });
      await payment.waitFor();
      const essentialNotice = disclosure.getByText("For educational and reference purposes only. View-only access; original PDF downloads and direct Google Drive access are not included. Rights in third-party materials remain with their respective rights holders.", { exact: true });
      await essentialNotice.waitFor({ state: "visible" });
      assert.ok((await essentialNotice.boundingBox()).y + (await essentialNotice.boundingBox()).height <= (await payment.boundingBox()).y);
      const questions = page.getByRole("button", { name: "Questions" });
      assert.equal(await questions.getAttribute("aria-expanded"), "false");
      await questions.focus();
      await page.keyboard.press("Enter");
      assert.equal(await questions.getAttribute("aria-expanded"), "true");
      await page.getByText("Is this a subscription?").waitFor();
      await page.keyboard.press("Space");
      assert.equal(await questions.getAttribute("aria-expanded"), "false");
      await page.getByText(/Uploading a screenshot does not automatically unlock/).waitFor();
      assert.equal(await page.getByRole("link", { name: "@nitishdotdev" }).getAttribute("href"),
        "https://www.instagram.com/nitishdotdev/");
      const details = disclosure.locator("details");
      assert.equal(await details.evaluate(el => el.open), false, "Offer disclosure starts collapsed");
      await page.locator("summary").filter({ hasText: "Viewing rights" }).click();
      assert.equal(await details.evaluate(el => el.open), true);
      await disclosure.waitFor();
      assert.match(await disclosure.innerText(), /Downloading original PDFs and direct Google Drive access are not included/);
      assert.match(await disclosure.innerText(), /Rights in third-party materials remain with their respective rights holders/);
      assert.equal(await disclosure.getByRole("link", { name: "Contact & Support" }).getAttribute("href"), "/contact");
      assert.ok((await disclosure.boundingBox()).y + (await disclosure.boundingBox()).height <= (await payment.boundingBox()).y);
      assert.deepEqual(writes, []);
      assert.equal(checkoutRequests, 0);
      await captureEvidence(page, `disclosure-${student ? "student" : "guest"}-${mobile ? "mobile" : "desktop"}-before`);
      await payment.click();
      await page.getByRole("heading", { name: "Pay ₹9" }).waitFor();
      await essentialNotice.waitFor({ state: "visible" });
      await disclosure.waitFor();
      assert.equal(await details.evaluate(el => el.open), false, "Checkout disclosure starts collapsed even if expanded on the offer");
      await disclosure.locator("summary").click();
      assert.equal(await details.evaluate(el => el.open), true);
      await disclosure.getByRole("link", { name: "Contact & Support" }).waitFor({ state: "visible" });
      await disclosure.locator("summary").click();
      assert.equal(await details.evaluate(el => el.open), false);
      assert.equal(checkoutRequests, 1);
      const paymentControl = mobile
        ? page.getByRole("img", { name: "UPI payment QR code" })
        : page.getByRole("link", { name: "Open UPI app" });
      const notice = await disclosure.boundingBox();
      assert.ok(notice.y + notice.height <= (await paymentControl.boundingBox()).y);
      await captureEvidence(page, `disclosure-${student ? "student" : "guest"}-${mobile ? "mobile" : "desktop"}-payment`);
    });
  }
}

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
  // The heading can appear before React effects and the catalog finish loading.
  // Exercise a connectivity transition on the hydrated page, not during startup.
  await page.getByRole("heading", { name: folders[0].name, exact: true }).waitFor();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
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
  const thumbnailRequests = [];
  guest.page.on("request", (request) => {
    if (/\/api\/public\/library\/files\/[^/]+\/thumbnail$/.test(new URL(request.url()).pathname)) thumbnailRequests.push(request.url());
  });
  await guest.page.goto(origin + "/explore/f/" + folders[0].nodeId + "/year-1-materials?year=2");
  await student.page.goto(origin + "/drive/folder/" + folders[0].nodeId);
  for (const { page } of [guest, student]) {
    await page.getByRole("heading", { name: "Year 1 Materials", exact: true }).waitFor();
    await page.getByRole("heading", { name: "A second.pdf", exact: true }).waitFor();
    assert.deepEqual(await page.getByRole("main").getByRole("heading", { level: 4 }).allTextContents(), ["Fixture Notes.pdf", "A second.pdf"]);
  }
  const guestCard = guest.page.getByRole("link", { name: /Fixture Notes\.pdf/ });
  assert.equal(await guestCard.getAttribute("href"), "/access/guest?resource=" + file.nodeId);
  assert.equal(await guest.page.getByRole("link", { name: "Resource details" }).count(), 0);
  const image = guestCard.locator("img");
  await image.waitFor();
  assert.equal(new URL(await image.getAttribute("src"), origin).pathname, "/catalog-thumbnail.svg");
  await image.scrollIntoViewIfNeeded();
  await guest.page.waitForFunction(() => Array.from(document.querySelectorAll("main img")).some((img) => img.src.endsWith("/catalog-thumbnail.svg") && img.complete && img.naturalWidth > 0));
  assert.deepEqual(thumbnailRequests, [], "default public images do not call the backend route");
  await guest.page.getByRole("button", { name: "Back to parent folder" }).click();
  await guest.page.waitForURL((url) => url.pathname === "/explore");
});


test("guest and student history is below folders and clear is account scoped", async (t) => {
  for (const student of [false, true]) {
    const { page } = await fixture(t, { student });
    await page.addInitScript(({ file, student, otherId }) => {
      const ownKey = student ? "studykarle:student-recent-uuid-v4:11" : "studykarle:public-recent-uuid-v4";
      const otherKey = student ? "studykarle:public-recent-uuid-v4" : "studykarle:student-recent-uuid-v4:11";
      if (!sessionStorage.getItem("history-fixture")) {
        localStorage.setItem(ownKey, JSON.stringify([file]));
        localStorage.setItem("studykarle:public-recent", JSON.stringify([{ ...file, nodeId: "legacy-storage-fixture" }]));
        localStorage.setItem("studykarle:student-recent:11", JSON.stringify([{ ...file, nodeId: "legacy-storage-fixture" }]));
        localStorage.setItem(otherKey, JSON.stringify([{ ...file, nodeId: otherId, name: "Other history.pdf" }]));
        localStorage.setItem("studykarle:notes:11", JSON.stringify({ files: [{ driveId: "legacy-storage-fixture" }] }));
        localStorage.setItem("studykarle:note:11:1", JSON.stringify({ note: { driveId: "legacy-storage-fixture" } }));
        localStorage.setItem("studykarle:pdfpos:11:drive:legacy-storage-fixture", JSON.stringify({ page: 2 }));
        localStorage.setItem("studykarle:pdfpos:11:note:1", JSON.stringify({ page: 7 }));
        sessionStorage.setItem("studykarle:returnTo", "/drive/file/legacy-storage-fixture");
        sessionStorage.setItem("history-fixture", "1");
      }
    }, { file, student, otherId: fixtureId("other-history") });
    await page.goto(origin + (student ? "/dashboard" : "/explore"));
    const main = page.getByRole("main");
    await main.getByRole("heading", { name: "Recently Viewed", exact: true }).waitFor();
    assert.equal(await main.getByRole("heading", { name: "Continue Studying", exact: true }).count(), 0);
    const headings = await main.getByRole("heading", { level: 2 }).allTextContents();
    assert.ok(headings.indexOf("Folders") >= 0);
    assert.ok(headings.indexOf("Folders") < headings.indexOf("Recently Viewed"));
    assert.equal(await main.getByText("Other history.pdf", { exact: true }).count(), 0);
    assert.equal(await page.evaluate(() => localStorage.getItem("studykarle:public-recent")), null);
    assert.equal(await page.evaluate(() => localStorage.getItem("studykarle:student-recent:11")), null);
    await page.waitForFunction(() =>
      !Object.keys(localStorage).some(key => key.includes("legacy-storage-fixture")) &&
      !Object.values(localStorage).some(value => value.includes("legacy-storage-fixture")) &&
      !sessionStorage.getItem("studykarle:returnTo"));
    assert.equal(await page.evaluate(() => localStorage.getItem("studykarle:notes:11")), null);
    assert.equal(await page.evaluate(() => localStorage.getItem("studykarle:note:11:1")), null);
    assert.equal(await page.evaluate(() => localStorage.getItem("studykarle:pdfpos:11:note:1")), JSON.stringify({ page: 7 }));

    await main.getByRole("button", { name: "Clear history" }).click();
    await main.getByRole("heading", { name: "Recently Viewed", exact: true }).waitFor({ state: "detached" });
    assert.equal(await page.evaluate((student) => localStorage.getItem(student ? "studykarle:student-recent-uuid-v4:11" : "studykarle:public-recent-uuid-v4"), student), null);
    assert.ok(await page.evaluate((student) => localStorage.getItem(student ? "studykarle:public-recent-uuid-v4" : "studykarle:student-recent-uuid-v4:11"), student));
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

test("retired study guide is absent and resolves to the client not-found page", async (t) => {
  const { page } = await fixture(t, { mobile: true });
  await page.goto(origin + "/");
  await page.getByRole("link", { name: "About StudyKarle", exact: true }).waitFor();
  assert.equal(await page.locator('a[href="/aktu-study-guide"]').count(), 0);

  await page.goto(origin + "/aktu-study-guide");
  await page.getByRole("heading", { name: "Page not found", exact: true }).waitFor();
  assert.match(await page.locator('meta[name="robots"]').getAttribute("content"), /noindex/);
});

test("obsolete provider-style bookmarks navigate to the generic catalog without requesting a resource", async (t) => {
  const { page } = await fixture(t);
  const requests = [];
  page.on("request", request => {
    const pathname = new URL(request.url()).pathname;
    if (pathname.startsWith("/api/public/library/nodes/") || pathname.startsWith("/api/public/library/files/")) requests.push(pathname);
  });
  await page.goto(origin + "/explore/f/legacy-storage-fixture/year-1");
  await page.waitForURL(origin + "/explore");
  await page.getByRole("heading", { name: "Browse Resources", exact: true }).waitFor();
  await page.goto(origin + "/resource/legacy-storage-fixture/notes");
  await page.waitForURL(origin + "/explore");
  await page.getByRole("heading", { name: "Browse Resources", exact: true }).waitFor();
  assert.deepEqual(requests, []);
});

test("landing hero loads a responsive WebP without horizontal overflow", async (t) => {
  for (const mobile of [true, false]) {
    const { page } = await fixture(t, { mobile });
    await page.goto(origin + "/");
    const hero = page.getByRole("img", { name: "StudyKarle student illustration" });
    await hero.waitFor({ state: "visible" });
    await page.waitForFunction(() => {
      const image = document.querySelector('img[alt="StudyKarle student illustration"]');
      return image?.complete && image.naturalWidth > 0;
    });
    const details = await hero.evaluate((image) => ({
      url: image.currentSrc,
      width: image.getAttribute("width"),
      height: image.getAttribute("height"),
      priority: image.getAttribute("fetchpriority"),
      overflow: document.documentElement.scrollWidth - window.innerWidth,
    }));
    assert.match(details.url, /\.webp$/);
    assert.deepEqual([details.width, details.height, details.priority], ["612", "408", "high"]);
    assert.ok(details.overflow <= 1, "homepage should fit the selected viewport");
  }
});

test("empty Saved offers accessible paths to search or browse notes", async (t) => {
  const { page, writes } = await fixture(t, { student: true });
  await page.goto(origin + "/saved");
  await page.getByText("No saved notes yet", { exact: true }).waitFor();
  const search = page.getByRole("link", { name: "Search notes", exact: true });
  const browse = page.getByRole("link", { name: "Browse by year", exact: true });
  assert.equal(await search.getAttribute("href"), "/search");
  assert.equal(await browse.getAttribute("href"), "/dashboard");
  assert.equal(await browse.getByRole("button").count(), 0);
  await search.click();
  await page.waitForURL((url) => url.pathname === "/search");
  assert.deepEqual(writes, []);
});

test("public file content precedes its thumbnail on mobile and the file stays gated", async (t) => {
  const path = "/resource/" + file.nodeId + "/" + file.slug;
  const resource = { node: file, ancestors: [], seo: { path, heading: file.name,
    title: file.name + " | StudyKarle", description: "Synthetic protected file.",
    accessNotice: "Protected files require approved StudyKarle access." } };
  for (const student of [false, true]) {
    const { page, writes } = await fixture(t, { student, mobile: true, resource });
    const fileRequests = [];
    page.on("request", (request) => {
      if (new URL(request.url()).pathname === "/api/drive/files/" + file.nodeId) fileRequests.push(request.url());
    });
    await page.goto(origin + path);
    const article = page.locator("article");
    const open = article.getByRole("link", { name: "Open File", exact: true });
    const image = article.locator("img");
    await open.waitFor();
    const layout = await article.evaluate((node) => {
      const heading = node.querySelector("h1").getBoundingClientRect();
      const cta = node.querySelector("a").getBoundingClientRect();
      const thumbnail = node.querySelector("img").getBoundingClientRect();
      return { heading: heading.top, cta: cta.bottom, image: thumbnail.top,
        viewport: window.innerHeight, overflow: document.documentElement.scrollWidth - window.innerWidth };
    });
    assert.ok(layout.heading < layout.cta && layout.cta < layout.image);
    assert.ok(layout.cta <= layout.viewport, "file action should fit in the initial mobile viewport");
    assert.ok(layout.overflow <= 1, "public resource should fit the mobile viewport");
    assert.equal(await image.getAttribute("width"), "220");
    assert.equal(await image.getAttribute("height"), "293");
    assert.deepEqual(fileRequests, [], "public metadata did not request the protected file");
    assert.equal(await open.getAttribute("href"), (student ? "/drive/file/" : "/access/guest?resource=") + file.nodeId);
    await open.click();
    await page.waitForURL((url) => url.pathname === (student ? "/access" : "/access/guest"));
    assert.equal(fileRequests.length, student ? 1 : 0);
    assert.deepEqual(writes, []);
  }
});

test("static subject finder navigates to the selected subject using the public search", async (t) => {
  const { page, writes } = await fixture(t);
  const searches = [];
  const subject = "Data Structures";
  const resource = { ...folders[1], nodeId: fixtureId("subject-finder-data-structures"), name: subject, slug: "data-structures" };
  await page.route("**/api/public/library/search?**", async (route) => {
    searches.push(new URL(route.request().url()).searchParams.get("q"));
    await route.fulfill({ json: { success: true, data: { items: [resource] } } });
  });
  await page.goto(origin + "/tools/aktu-subject-code-finder/index.html");
  await page.getByRole("link", { name: "Search for Data Structures resources", exact: true }).click();
  await page.waitForURL(url => url.pathname === "/explore/search" && url.searchParams.get("q") === subject);
  await page.getByText(subject, { exact: true }).waitFor();
  assert.equal(await page.getByRole("searchbox", { name: "Search academic resources" }).inputValue(), subject);
  assert.deepEqual(searches, [subject]);
  assert.equal(await page.getByRole("link", { name: "Open folder", exact: true }).getAttribute("href"),
    "/explore/f/" + resource.nodeId + "/" + resource.slug);
  assert.deepEqual(writes, []);
});

test("public search keeps the newest request and uses URL history without opening files", async (t) => {
  const { page, writes } = await fixture(t);
  const searches = [];
  let release;
  const hold = new Promise((resolve) => { release = resolve; });
  t.after(release);
  await page.route("**/api/public/library/search?**", async (route) => {
    const q = new URL(route.request().url()).searchParams.get("q");
    searches.push(q);
    if (q === "old" && searches.length === 1) await hold;
    const item = { ...file, nodeId: fixtureId("fixture-" + q), name: q + " result", path: "Fixture" };
    await route.fulfill({ json: { success: true, data: { items: [item] } } }).catch(() => {
      // The browser may discard a request superseded by a newer query.
    });
  });
  const pending = page.waitForRequest((r) => new URL(r.url()).searchParams.get("q") === "old" && r.url().includes("/api/public/library/search"));
  await page.goto(origin + "/explore/search?q=old", { waitUntil: "domcontentloaded" });
  await pending;
  const input = page.getByRole("searchbox", { name: "Search academic resources" });
  await input.fill("  latest  ");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await page.waitForURL((url) => url.searchParams.get("q") === "latest");
  await page.getByText("latest result", { exact: true }).waitFor();
  assert.equal(await page.locator('meta[name="robots"]').getAttribute("content"), "noindex, nofollow");
  assert.equal(await page.locator('link[rel="canonical"]').count(), 0);
  assert.equal(await page.title(), "Search Academic Resources | StudyKarle");
  release();
  assert.equal(await page.getByText("old result", { exact: true }).count(), 0);
  await page.goBack();
  await page.getByText("old result", { exact: true }).waitFor();
  assert.equal(await input.inputValue(), "old");
  await input.fill("");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await page.waitForURL((url) => !url.searchParams.has("q"));
  assert.deepEqual(searches, ["old", "latest", "old"]);
  assert.deepEqual(writes, []);
});


test("search metadata returns to the canonical catalog when leaving through SPA navigation", async (t) => {
  const { page } = await fixture(t);
  await page.goto(origin + "/explore");
  await page.getByRole("heading", { name: "Browse Resources", exact: true }).waitFor();
  await page.getByRole("link", { name: /Search/ }).first().click();
  await page.waitForURL((url) => url.pathname === "/explore/search");
  await page.getByRole("heading", { name: "Search resources", exact: true }).waitFor();
  assert.equal(await page.locator('meta[name="robots"]').getAttribute("content"), "noindex, nofollow");
  assert.equal(await page.locator('link[rel="canonical"]').count(), 0);
  await page.goBack();
  await page.getByRole("heading", { name: "Browse Resources", exact: true }).waitFor();
  assert.equal(await page.locator('meta[name="robots"]').getAttribute("content"), "index, follow, max-image-preview:large");
  assert.equal(await page.locator('link[rel="canonical"]').getAttribute("href"), "https://www.studykarle.me/explore");
});

const PUBLIC_ICON_FONT = "/fonts/material-symbols-public-v1.woff2";
const FULL_ICON_FONT = "/fonts/material-symbols-outlined.woff2";
const LOGIN_ICON_FONT = "/fonts/material-symbols-login-v1.woff2";

function observeIconFonts(page) {
  const paths = new Set();
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.origin === origin && request.resourceType() === "font") paths.add(url.pathname);
  });
  return paths;
}

async function assertRenderedSymbol(icon, family) {
  const info = await icon.evaluate((element) => {
    const style = getComputedStyle(element);
    const range = document.createRange();
    range.selectNodeContents(element);
    return {
      family: style.fontFamily,
      measuredText: range.getBoundingClientRect().width / parseFloat(style.fontSize),
    };
  });
  assert.ok(info.family.includes(family), "expected " + family + ", got " + info.family);
  assert.ok(info.measuredText >= 0.7 && info.measuredText <= 1.3,
    "expected a one-em glyph rather than clipped ligature-name text");
}

for (const mobile of [true, false]) {
  test("cold landing uses only the local public icon subset on " + (mobile ? "mobile" : "desktop"), async (t) => {
    const { page } = await fixture(t, { mobile });
    const requests = observeIconFonts(page);
    const loaded = page.waitForResponse((response) => response.url() === origin + PUBLIC_ICON_FONT && response.ok());
    await page.goto(origin + "/");
    await page.getByRole("heading", { level: 1, name: /Engineering Notes/ }).waitFor();
    const primary = page.getByRole("link", { name: "Get Started", exact: true }).first();
    await primary.waitFor();
    await page.locator("footer .material-symbols-public").first().scrollIntoViewIfNeeded();
    await page.evaluate(() => document.fonts.ready);
    await loaded;
    const arrow = primary.locator(".material-symbols-public");
    assert.equal(await arrow.getAttribute("aria-hidden"), "true");
    await assertRenderedSymbol(arrow, "Material Symbols Public");

    if (mobile) {
      const toggle = page.getByRole("button", { name: "Toggle menu", exact: true });
      await toggle.click();
      assert.equal(await toggle.getAttribute("aria-expanded"), "true");
      const close = toggle.locator(".material-symbols-public");
      assert.equal((await close.textContent()).trim(), "close");
      assert.equal(await close.getAttribute("aria-hidden"), "true");
      await assertRenderedSymbol(close, "Material Symbols Public");
    }
    assert.ok(requests.has(PUBLIC_ICON_FONT));
    assert.ok(!requests.has(FULL_ICON_FONT), "cold landing unexpectedly downloaded the full icon font");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), mobile ? 390 : 1280);
  });
}

test("sign-in shapes both password icons and falls back to the full font only for an unlisted name", async (t) => {
  const { page } = await fixture(t, { mobile: true });
  const requests = observeIconFonts(page);
  const loaded = page.waitForResponse((response) => response.url() === origin + LOGIN_ICON_FONT && response.ok());
  await page.goto(origin + "/login");
  const show = page.getByRole("button", { name: "Show password", exact: true });
  await show.waitFor();
  await page.evaluate(() => document.fonts.ready);
  await loaded;
  await assertRenderedSymbol(show.locator(".material-symbols-outlined"), "Material Symbols Login");
  await show.click();
  const hide = page.getByRole("button", { name: "Hide password", exact: true });
  const symbol = hide.locator(".material-symbols-outlined");
  assert.equal((await symbol.textContent()).trim(), "visibility_off");
  await assertRenderedSymbol(symbol, "Material Symbols Login");
  assert.deepEqual([...requests], [LOGIN_ICON_FONT]);

  const original = page.waitForResponse((response) => response.url() === origin + FULL_ICON_FONT && response.ok());
  await symbol.evaluate((node) => {
    node.dataset.inputSymbol = "search";
    node.textContent = "search";
  });
  await original;
  await page.evaluate(() => document.fonts.ready);
  await assertRenderedSymbol(symbol, "Material Symbols Outlined");
  assert.deepEqual([...requests], [LOGIN_ICON_FONT, FULL_ICON_FONT]);
});

for (const mobile of [true, false]) {
  test("login quote and password toggle preserve responsive alignment " + (mobile ? "mobile" : "desktop"), async (t) => {
    const { page, writes } = await fixture(t, { mobile });
    await page.goto(origin + "/login");
    const field = page.locator("#password");
    await field.waitFor();
    const quote = page.getByText(/The beautiful thing about learning is that no one can take it away from you\./);
    assert.equal(await quote.count(), 1);
    assert.equal(await quote.isVisible(), !mobile);
    const assertToggle = async (name) => {
      const toggle = page.getByRole("button", { name, exact: true });
      const inputBox = await field.boundingBox();
      const buttonBox = await toggle.boundingBox();
      const glyphBox = await toggle.locator("[data-input-symbol]").boundingBox();
      assert.ok(inputBox && buttonBox && glyphBox);
      assert.ok(buttonBox.width >= 44 && buttonBox.height >= 44, "touch target remains at least 44px");
      assert.ok(Math.abs(inputBox.y + inputBox.height / 2 - (glyphBox.y + glyphBox.height / 2)) <= 1);
      assert.ok(buttonBox.x >= inputBox.x && buttonBox.x + buttonBox.width <= inputBox.x + inputBox.width + 1);
      assert.ok(await field.evaluate(input => parseFloat(getComputedStyle(input).paddingRight)) >= 44);
      return toggle;
    };
    await (await assertToggle("Show password")).click();
    assert.equal(await field.getAttribute("type"), "text");
    await (await assertToggle("Hide password")).click();
    assert.equal(await field.getAttribute("type"), "password");
    await page.getByRole("button", { name: "Login", exact: true }).click();
    await page.locator("#password-error").waitFor();
    await assertToggle("Show password");
    assert.deepEqual(writes, []);
  });
}

test("unknown runtime icon names fall back explicitly to the unchanged full local font", async () => {
  const { materialSymbolClass, publicSymbolNames } = await import("../src/utils/publicMaterialSymbols.mjs");
  for (const name of publicSymbolNames) {
    assert.equal(materialSymbolClass(name), "material-symbols-outlined material-symbols-public");
  }
  for (const name of ["visibility", "visibility_off", "future_dynamic_icon", undefined]) {
    assert.equal(materialSymbolClass(name), "material-symbols-outlined");
  }
});

const CATALOG_ICON_FONT = "/fonts/material-symbols-catalog-v1.woff2";

for (const mobile of [true, false]) {
  test("cold signed-out catalog root loads only catalog icons on " + (mobile ? "mobile" : "desktop"), async (t) => {
    const { page } = await fixture(t, { mobile, rootMode: "broken-thumbnail" });
    const fonts = observeIconFonts(page);
    const loaded = page.waitForResponse((r) => r.url() === origin + CATALOG_ICON_FONT && r.ok());
    await page.goto(origin + "/explore");
    const folder = page.getByRole("heading", { name: "Year 1 Materials", exact: true });
    await folder.waitFor();
    const pdf = page.locator('[data-catalog-symbol="picture_as_pdf"]');
    await page.getByRole("heading", { name: file.name, exact: true }).scrollIntoViewIfNeeded();
    await pdf.waitFor();
    await loaded;
    await page.evaluate(() => document.fonts.ready);
    for (const name of ["folder", "arrow_forward", "picture_as_pdf"]) {
      const symbol = page.locator('[data-catalog-symbol="' + name + '"]:visible').first();
      assert.equal(await symbol.getAttribute("aria-hidden"), "true");
      await assertRenderedSymbol(symbol, "Material Symbols Catalog");
    }
    assert.ok(fonts.has(CATALOG_ICON_FONT));
    assert.ok(!fonts.has(FULL_ICON_FONT));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), mobile ? 390 : 1280);
  });
}

test("catalog empty state and failure/retry still render scoped icons", async (t) => {
  for (const rootMode of ["empty", "retry"]) {
    const { page } = await fixture(t, { mobile: true, rootMode });
    const fonts = observeIconFonts(page);
    await page.goto(origin + "/explore");
    const symbol = page.locator('[data-catalog-symbol="' + (rootMode === "empty" ? "folder_open" : "error") + '"]');
    await symbol.waitFor();
    await page.evaluate(() => document.fonts.ready);
    await assertRenderedSymbol(symbol, "Material Symbols Catalog");
    if (rootMode === "retry") {
      await page.getByRole("button", { name: "Try again", exact: true }).click();
      await page.getByRole("heading", { name: "Year 1 Materials", exact: true }).waitFor();
    }
    assert.ok(!fonts.has(FULL_ICON_FONT));
  }
});

test("cold descendant, signed-in search and dashboard keep the original icon font", async (t) => {
  for (const [path, student] of [["/explore/f/" + folders[0].nodeId + "/year-1-materials",false],["/search",true],["/dashboard",true]]) {
    const { page } = await fixture(t, { mobile: true, student });
    const fonts = observeIconFonts(page);
    const loaded = page.waitForResponse((r) => r.url() === origin + FULL_ICON_FONT && r.ok());
    await page.goto(origin + path);
    await loaded;
    assert.ok(fonts.has(FULL_ICON_FONT), path);
    assert.ok(!fonts.has(CATALOG_ICON_FONT), path);
  }
});

test("unlisted ligature under the catalog wrapper uses original local font", async (t) => {
  const { page } = await fixture(t, { mobile: true });
  const fonts = observeIconFonts(page);
  await page.goto(origin + "/explore");
  const wrapper = page.locator('[data-explore-icons="subset"]');
  await wrapper.waitFor();
  await wrapper.evaluate((el) => {
    const span = document.createElement("span");
    span.className = "material-symbols-outlined";
    span.dataset.catalogSymbol = "visibility_off";
    span.textContent = "visibility_off";
    el.appendChild(span);
    // Flush layout so the inserted icon has requested its font before awaiting readiness.
    span.getBoundingClientRect();
    return document.fonts.ready.then(() => undefined);
  });
  await assertRenderedSymbol(wrapper.locator('[data-catalog-symbol="visibility_off"]'), "Material Symbols Outlined");
  assert.ok(fonts.has(FULL_ICON_FONT));
});

// Use the real resource bootstrap and deliberately block the same two XHRs
// that a reader respecting the site's /api/ exclusion cannot make.
async function directCatalog(t, { resource = false, response = 0, mismatch = false } = {}) {
  const { page, writes } = await fixture(t, { mobile: true });
  const path = resource ? "/resource/" + file.nodeId + "/" + file.slug
    : "/explore/f/" + folders[0].nodeId + "/" + folders[0].slug;
  const requested = resource ? "/api/public/library/files/" + file.nodeId : "/api/public/library/nodes/" + folders[0].nodeId;
  const destination = resource ? "/access/guest?resource=" + file.nodeId : "/resource/" + file.nodeId + "/" + file.slug;
  const markup = '<!doctype html><html lang="en"><head><title>Verified public guide</title>' +
    '<link rel="canonical" href="https://www.studykarle.me' + path + '">' +
    '<meta name="robots" content="index, follow"><script type="module" src="/resource-app-v2.js"></script></head>' +
    '<body><div id="root" data-catalog-path="' + (mismatch ? path + "-old" : path) + '">' +
    '<div class="catalog-fallback"><main><h1>Verified public guide</h1><p>Checked academic context.</p>' +
    '<a href="' + destination + '">' + (resource ? "Open File" : "Related public resource") + '</a></main></div></div></body></html>';
  await page.route(origin + path, (route) => route.fulfill({ contentType: "text/html", body: markup }));
  await page.route(origin + "/api/auth/me", (route) => route.abort());
  await page.route(origin + requested, (route) => response
    ? route.fulfill({ status: response, json: { success: false, message: "Catalog request declined." } })
    : route.abort());
  const settled = page.waitForEvent(response ? "response" : "requestfailed", r => r.url() === origin + requested);
  await page.goto(origin + path);
  await settled;
  await page.waitForLoadState("networkidle");
  assert.deepEqual(writes, []);
  return { page, path, destination };
}

test("public catalog HTML and protected actions survive blocked metadata and temporary outages", async (t) => {
  for (const [resource, response] of [[false, 0], [true, 0], [false, 503], [true, 429]]) {
    const { page, path, destination } = await directCatalog(t, { resource, response });
    assert.equal(await page.title(), "Verified public guide");
    assert.equal(await page.locator('link[rel="canonical"]').getAttribute("href"), "https://www.studykarle.me" + path);
    assert.equal(await page.locator('meta[name="robots"]').getAttribute("content"), "index, follow");
    assert.deepEqual(await page.locator("h1").allTextContents(), ["Verified public guide"]);
    assert.equal(await page.getByText("Checked academic context.").count(), 1);
    assert.equal(await page.locator("main a").getAttribute("href"), destination);
    assert.equal(await page.locator('a[href^="/drive/"], a[href^="/api/"]').count(), 0);
    await page.close();
  }
});

test("public catalog HTML never overrides another path, a real removal or a denial", async (t) => {
  for (const options of [{ response: 404 }, { resource: true, response: 410 },
    { resource: true, response: 403 }, { mismatch: true }]) {
    const { page } = await directCatalog(t, options);
    assert.equal(await page.locator(".catalog-fallback").count(), 0);
    assert.equal(await page.getByRole("heading", { name: "Verified public guide" }).count(), 0);
    assert.equal(await page.getByText("Checked academic context.").count(), 0);
    if (options.resource) {
      assert.equal(await page.locator('meta[name="robots"]').getAttribute("content"), "noindex, nofollow");
      assert.equal(await page.locator('link[rel="canonical"]').count(), 0);
    }
    await page.close();
  }
});

// The Year 1 hub has no file summary or curated study sections. Its server
// collection and ordinary links must still be readable when JS boots but
// the API is not accessible to the crawler.
test("the new Year 1 collection keeps its headings and group links without API access", async (t) => {
  const hub = { path: "/explore/f/" + fixtureId("year-one-hub") + "/year-1" };
  // Runtime mapped group URLs are distinct from the generic build-time browse link.
  const groups = [
    { label: "Physics Group", path: "/explore/f/" + fixtureId("year-one-physics") + "/first-year-physics-group" },
    { label: "Chemistry Group", path: "/explore/f/" + fixtureId("year-one-chemistry") + "/first-year-chemistry-group" },
  ];
  assert.ok(hub);
  assert.equal(groups.length, 2);
  const { page, writes } = await fixture(t, { mobile: true });
  const requested = origin + "/api/public/library/nodes/" + hub.path.split("/").at(-2);
  const headline = "AKTU B.Tech First-Year Notes and Question Papers";
  const canonical = "https://www.studykarle.me" + hub.path;
  const doc = '<!doctype html><html lang="en"><head><title>' + headline +
    ' | StudyKarle</title><meta name="robots" content="index, follow">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<link rel="canonical" href="' + canonical + '">' +
    '<script type="module" src="/resource-app-v2.js"></script></head>' +
    '<body><div id="root" data-catalog-path="' + hub.path + '"><div class="catalog-fallback">' +
    '<main><h1>' + headline + '</h1><p>Find your first-year subject group.</p><ul>' +
    groups.map(({ path, label }) => '<li><a href="' + path + '">' + label + '</a></li>').join("") +
    '</ul></main></div></div></body></html>';
  await page.route(origin + hub.path, route => route.fulfill({ contentType: "text/html", body: doc }));
  await page.route(origin + "/api/auth/me", route => route.abort());
  await page.route(requested, route => route.abort());
  const attempted = page.waitForEvent("requestfailed", r => r.url() === requested);
  await page.goto(origin + hub.path);
  await attempted;
  await page.waitForLoadState("networkidle");
  assert.equal(await page.title(), headline + " | StudyKarle");
  assert.equal(await page.locator("link[rel=canonical]").getAttribute("href"), canonical);
  assert.equal(await page.locator("meta[name=robots]").getAttribute("content"), "index, follow");
  assert.deepEqual(await page.locator("h1").allTextContents(), [headline]);
  assert.equal(await page.locator("[data-study-guide]").count(), 0);
  assert.deepEqual(await page.locator("main a").evaluateAll(links => links.map(a => a.getAttribute("href"))), groups.map(g => g.path));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(writes, []);
});

// A crawler that blocks metadata must never enter the application, even if
// the intermediary presents a generic HTTP error rather than a failed XHR.
test("public catalog never boots user code on an intermediary denial", async (t) => {
  const { page, writes } = await fixture(t, { mobile: true });
  const path = "/explore/f/" + folders[0].nodeId + "/" + folders[0].slug;
  const payload = '<!doctype html><html><head><title>Public catalog</title>' +
    '<script type="module" src="/resource-app-v2.js"></script></head><body><div id="root" data-catalog-path="' +
    path + '"><div class="catalog-fallback"><main><h1>Public catalog</h1>' +
    '<a href="/explore">Browse Resources</a></main></div></div></body></html>';
  let reads = 0;
  let sessions = 0;
  await page.route(origin + path, (r) => r.fulfill({ body: payload, contentType: "text/html" }));
  await page.route(origin + "/api/public/library/nodes/" + folders[0].nodeId, (r) => {
    reads++;
    return r.fulfill({ status: 403, body: "Blocked by intermediary", contentType: "text/plain" });
  });
  await page.route(origin + "/api/auth/me", (r) => {
    sessions++;
    return r.abort();
  });
  await page.goto(origin + path);
  await page.waitForLoadState("networkidle");
  assert.equal(reads, 1);
  assert.equal(sessions, 0);
  assert.equal(await page.locator("#root > .catalog-fallback h1").textContent(), "Public catalog");
  assert.equal(await page.locator("main a").getAttribute("href"), "/explore");
  assert.deepEqual(writes, []);
});

const SEARCH_ICON_FONT = "/fonts/material-symbols-search-v1.woff2";
for (const mobile of [true, false]) for (const viewerRole of ["guest", "student", "admin"]) {
  test("one public search font for delayed " + viewerRole + ", mobile=" + mobile, async (t) => {
    let finish;
    const authGate = new Promise((resolve) => { finish = resolve; });
    t.after(() => finish());
    const { page } = await fixture(t, { mobile, authGate, viewerRole });
    const fonts = observeIconFonts(page);
    const loaded = page.waitForResponse((r) => r.url() === origin + SEARCH_ICON_FONT && r.ok());
    const auth = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/auth/me");
    await page.goto(origin + "/explore/search" + (mobile ? "" : "?q=fixture"), { waitUntil: "domcontentloaded" });
    const shell = page.locator('[data-explore-icons="search"]');
    await shell.getByRole("link", { name: "Get Access", exact: true }).waitFor();
    await loaded;
    await page.evaluate(() => document.fonts.ready);
    const icons = shell.locator(".material-symbols-outlined:visible");
    assert.ok(await icons.count());
    for (const icon of await icons.all()) await assertRenderedSymbol(icon, "Material Symbols Search");
    finish();
    assert.equal((await auth).status(), viewerRole === "guest" ? 401 : 200);
    if (viewerRole === "student") await shell.getByRole("link", { name: "Saved Notes", exact: true }).waitFor();
    if (viewerRole === "admin") {
      if (mobile) await shell.getByRole("combobox", { name: "Admin tools" }).waitFor();
      else await shell.getByRole("link", { name: "Payments", exact: true }).waitFor();
    }
    await page.evaluate(() => document.fonts.ready);
    for (const icon of await icons.all()) await assertRenderedSymbol(icon, "Material Symbols Search");
    assert.deepEqual([...fonts], [SEARCH_ICON_FONT]);
    assert.equal(await page.locator('meta[name="robots"]').getAttribute("content"), "noindex, nofollow");
    assert.equal(await page.locator('link[rel="canonical"]').count(), 0);
  });
}
test("non-search ligature uses unchanged original even inside the search shell", async (t) => {
  const { page } = await fixture(t, { mobile: true });
  await page.goto(origin + "/explore/search");
  const shell = page.locator('[data-explore-icons="search"]');
  const original = page.waitForResponse((r) => r.url() === origin + FULL_ICON_FONT && r.ok());
  await shell.evaluate((root) => {
    const span = document.createElement("span");
    span.className = "material-symbols-outlined";
    span.dataset.catalogSymbol = "visibility_off";
    span.textContent = "visibility_off";
    root.appendChild(span);
  });
  await original;
  await page.evaluate(() => document.fonts.ready);
  await assertRenderedSymbol(shell.locator('[data-catalog-symbol="visibility_off"]'), "Material Symbols Outlined");
});

test("sign-in uses four scoped icons and downloads artwork only when visible", async (t) => {
  const assets = await fs.readdir(path.join(__dirname, "../dist/assets"));
  const artwork = assets.filter((name) => /^login[-.][A-Za-z0-9_-]+\.png$/.test(name));
  assert.equal(artwork.length, 1, "exactly one built sign-in illustration");
  const illustrationPath = { test: (value) => value === "/assets/" + artwork[0] };
  for (const width of [390, 767, 768, 1280]) {
    const { page, writes } = await fixture(t, { mobile: width < 768, nativeStaticRequests: true });
    const fonts = observeIconFonts(page);
    await page.setViewportSize({ width, height: 844 });
    const requests = new Map();
    const diagnostics = [];
    const isArtwork = request => illustrationPath.test(new URL(request.url()).pathname);
    page.on("request", request => {
      if (!isArtwork(request)) return;
      let resolveTerminal;
      const terminal = new Promise(resolve => { resolveTerminal = resolve; });
      requests.set(request, { finished: false, status: null, error: null, terminal, resolveTerminal });
      diagnostics.push({ event: "request", resourceType: request.resourceType(), method: request.method() });
    });
    page.on("requestfailed", request => {
      if (!isArtwork(request)) return;
      const error = request.failure()?.errorText;
      const attempt = requests.get(request);
      attempt.error = error;
      diagnostics.push({ event: "failed", error });
      attempt.resolveTerminal();
    });
    page.on("response", response => {
      if (!isArtwork(response.request())) return;
      requests.get(response.request()).status = response.status();
      diagnostics.push({ event: "response", status: response.status() });
    });
    page.on("requestfinished", request => {
      if (!isArtwork(request)) return;
      const attempt = requests.get(request);
      attempt.finished = true;
      diagnostics.push({ event: "finished" });
      attempt.resolveTerminal();
    });
    const assertArtworkTransfer = async expected => {
      if (expected) {
        // The completed image can decode while Firefox's cancelled first attempt
        // is still awaiting its terminal event. Observe each attempt explicitly;
        // never treat an unresolved request as a cancellation or a completed transfer.
        const deadline = Date.now() + 5000;
        for (;;) {
          const pending = [...requests.values()].filter(attempt => !attempt.finished && attempt.error === null);
          if (!pending.length) break;
          let timer;
          try {
            await Promise.race([
              Promise.all(pending.map(attempt => attempt.terminal)),
              new Promise((_, reject) => {
                timer = setTimeout(() => reject(new Error(
                  "Unsettled artwork request at width " + width + " " + JSON.stringify(diagnostics)
                )), Math.max(0, deadline - Date.now()));
              }),
            ]);
          } finally {
            clearTimeout(timer);
          }
        }
      }
      const message = "illustration transfers at width " + width + " " + JSON.stringify(diagnostics);
      const attempts = [...requests.values()];
      if (!expected) {
        assert.equal(attempts.length, 0, message);
        return;
      }
      const completed = attempts.filter(attempt => attempt.finished);
      const cancelled = attempts.filter(attempt => attempt.error !== null);
      assert.equal(completed.length, 1, message);
      assert.equal(completed[0].status, 200, message);
      assert.equal(attempts.length, completed.length + cancelled.length, message);
      // Firefox can cancel a responsive image before any response headers and
      // immediately retry it. This is not a second completed download. Keep
      // the exception bounded and reject every other error or duplicate transfer.
      assert.ok(cancelled.length <= (engine === "firefox" ? 1 : 0), message);
      for (const attempt of cancelled) {
        assert.equal(attempt.error, "NS_BINDING_ABORTED", message);
        assert.equal(attempt.status, null, message);
        assert.equal(attempt.finished, false, message);
      }
    };
    // Wait for the assets we assert on. Unrelated requests can keep Firefox busy.
    const artworkFinished = width >= 768
      ? page.waitForEvent("requestfinished", { predicate: isArtwork, timeout: 30000 })
      : Promise.resolve();
    await Promise.all([
      page.goto(origin + "/login", { waitUntil: "domcontentloaded", timeout: 30000 }),
      artworkFinished,
    ]);
    const illustration = page.getByAltText("Book catalogue illustration", { exact: true });
    const email = page.locator('input[type="email"]');
    await email.waitFor();
    if (width >= 768) await illustration.evaluate(image => image.decode());
    await page.locator('[data-input-symbol="mail"]').evaluate(async icon => {
      icon.getBoundingClientRect();
      await document.fonts.ready;
    });
    const field = page.locator("#password");
    const checkSymbol = async (name) => {
      const icon = page.locator('[data-form-icons="login"] [data-input-symbol="' + name + '"]');
      assert.equal((await icon.textContent()).trim(), name);
      assert.equal(await icon.getAttribute("aria-hidden"), "true");
      await assertRenderedSymbol(icon, "Material Symbols Login");
    };
    await checkSymbol("lock");
    await checkSymbol("mail");
    await checkSymbol("visibility");
    assert.equal(await field.getAttribute("type"), "password");
    await page.getByRole("button", { name: "Show password", exact: true }).click();
    await checkSymbol("visibility_off");
    assert.equal(await field.getAttribute("type"), "text");
    await page.getByRole("button", { name: "Hide password", exact: true }).click();
    assert.equal(await field.getAttribute("type"), "password");
    assert.deepEqual(writes, []);
    assert.deepEqual([...fonts], [LOGIN_ICON_FONT]);
    assert.equal(await page.locator('meta[name="robots"]').getAttribute("content"), "noindex, nofollow");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    assert.equal(await illustration.isVisible(), width >= 768);
    assert.equal(await illustration.locator("xpath=ancestor::picture").count(), 0);
    assert.equal(await illustration.getAttribute("srcset"), null);
    if (width < 768) assert.match(await illustration.getAttribute("src"), /^data:image\/gif;base64,/);
    await assertArtworkTransfer(width >= 768 ? 1 : 0);
    if (width >= 768) {
      const asset = await illustration.evaluate(node => ({ width: node.naturalWidth, height: node.naturalHeight, url: node.currentSrc }));
      assert.deepEqual([asset.width, asset.height], [541, 461]);
      assert.ok(illustrationPath.test(new URL(asset.url).pathname));
    }
    if (width === 767) {
      await illustration.evaluate(node => { node.dataset.resizeFixture = "original"; });
      const loadAfterResize = page.waitForResponse(response =>
        illustrationPath.test(new URL(response.url()).pathname) && response.ok());
      await page.setViewportSize({ width: 768, height: 844 });
      await (await loadAfterResize).finished();
      await illustration.waitFor();
      await illustration.evaluate(image => image.decode());
      assert.equal(await illustration.getAttribute("data-resize-fixture"), "original");
      assert.ok(illustrationPath.test(new URL(await illustration.evaluate(node => node.src)).pathname));
      await assertArtworkTransfer(1);
      assert.ok(await email.isVisible());
    }
  }
});

test("Forgot Password sends a request only when the student submits", async (t) => {
  const { page, writes } = await fixture(t, { mobile: true });
  await page.goto(origin + "/forgot-password");
  await page.locator("#email").fill("example@example.com");
  assert.equal(writes.length, 0);
  await page.getByRole("button", { name: "Send reset code" }).click();
  await page.getByRole("button", { name: "Verify code" }).waitFor();
  assert.deepEqual(writes.map(([path]) => path), ["/auth/forgot-password"]);
});

test("mobile Admin Recent Activity identifies the reset target without implying a login or password change", async (t) => {
  const { page } = await fixture(t, { mobile: true, viewerRole: "admin" });
  const createdAt = "2026-12-16T10:00:00Z";
  await page.route("**/api/admin/stats", route => route.fulfill({ json: { success: true, data: {
    totalNotes: 1, totalUsers: 2, totalViews: 0, totalSizeBytes: 42, recentUploads: [],
    pdfActivity: [
      { id: 1, activityType: "password_reset_requested", userId: 11, userName: "Fixture Student", userEmail: "not-for-display@example.invalid", createdAt },
      { id: 2, activityType: "user_login", userId: 12, userName: "Another account", createdAt },
      { id: 3, activityType: "pdf_opened", userId: 12, userName: "Another account", pdfName: "Preview notes", createdAt },
    ],
  } } }));
  await page.goto(origin + "/admin");
  await page.getByRole("heading", { name: "Recent Activity" }).waitFor();
  const event = page.getByRole("listitem").filter({ hasText: "Password reset requested" });
  await event.waitFor();
  assert.match(await event.textContent(), /Account #11 · Fixture Student/);
  assert.doesNotMatch(await event.textContent(), /@|logged in|password changed|code sent|password_reset_requested/i);
  assert.equal(await event.getByRole("link").count(), 0);
  assert.equal(await event.locator("span[title]").count(), 1);
  await page.getByText("User Login", { exact: true }).waitFor();
  await page.getByText("Preview notes", { exact: true }).waitFor();
  assert.ok(await event.evaluate(el => el.scrollWidth <= el.clientWidth));
});

test("admin shows first password setup with a name and time, attributing only redeemed welcome links", async (t) => {
  const { page } = await fixture(t, { mobile: true, viewerRole: "admin" });
  const createdAt = "2026-12-16T10:00:00Z";
  await page.route("**/api/admin/stats", route => route.fulfill({ json: { success: true, data: {
    totalNotes: 1, totalUsers: 3, totalViews: 0, totalSizeBytes: 42, recentUploads: [],
    pdfActivity: [
      { id: 1, activityType: "welcome_password_set", userId: 11, userName: "Example Student", userEmail: "hidden@example.invalid", createdAt },
      { id: 2, activityType: "first_password_set", userId: 12, userName: "Fallback Student", createdAt },
      { id: 3, activityType: "first_password_set", userId: null, userName: null, createdAt },
    ],
  } } }));
  await page.goto(origin + "/admin");
  const events = page.getByRole("listitem").filter({ hasText: "First password set" });
  await events.first().waitFor();
  assert.equal(await events.count(), 3);
  const link = events.filter({ hasText: "Example Student" });
  assert.match(await link.textContent(), /via welcome link/);
  assert.match(await link.locator("span[title]").textContent(), /2026.*[0-9]:[0-9]{2}/);
  assert.doesNotMatch(await events.filter({ hasText: "Fallback Student" }).textContent(), /welcome/i);
  assert.equal(await events.filter({ hasText: "Unknown account" }).count(), 1);
  assert.doesNotMatch((await events.allTextContents()).join(" "), /@|logged in|password_reset_requested|password_set/i);
  assert.equal(await events.getByRole("link").count(), 0);
  assert.ok(await link.evaluate(el => el.scrollWidth <= el.clientWidth));
});

for (const mobile of [true, false]) {
  test(`${mobile ? "mobile" : "desktop"} payment review enables approval only after a fresh attestation`, async (t) => {
    const { page, writes } = await fixture(t, { mobile, viewerRole: "admin" });
    const template = {
      studentName: "Synthetic Student", studentEmail: "fixture@example.invalid", utr: "STUDENTCLAIM",
      amountRupees: 9, status: "pending", createdAt: "2026-12-17T00:00:00Z", hasScreenshot: true,
    };
    await page.route("**/api/admin/payments?*", route => route.fulfill({ json: { success: true, data: {
      payments: [{...template, id: 88, paymentReference: "SK-FIRST"}, {...template, id: 89, paymentReference: "SK-SECOND"},
        {...template, id: 90, paymentReference: "SK-NOPROOF", hasScreenshot: false}],
    } } }));
    const attempts = [];
    await page.route("**/api/admin/payments/88/approve", route => {
      attempts.push(route.request().postDataJSON());
      return route.fulfill({json: {success: true, data: {status: "approved"}}});
    });
    await page.goto(origin + "/admin/payments");
    const open = page.getByRole("button", { name: "Open", exact: true });
    await open.first().click();
    const confirm = page.getByRole("checkbox", {name: "I have verified and received the payment."});
    const approve = page.getByRole("button", {name: "Approve", exact: true});
    assert.equal(await page.getByRole("textbox", {name: "Reference from your bank"}).count(), 0);
    assert.equal(await approve.isDisabled(), true);
    await confirm.check();
    assert.equal(await approve.isEnabled(), true);
    await confirm.uncheck();
    assert.equal(await approve.isDisabled(), true);
    await confirm.check();
    await page.getByRole("button", {name: "Close dialog", exact: true}).last().click();
    await open.nth(1).click();
    assert.equal(await confirm.isChecked(), false);
    assert.equal(await approve.isDisabled(), true);
    await page.getByRole("button", {name: "Close dialog", exact: true}).last().click();
    await open.last().click();
    assert.equal(await confirm.count(), 0);
    assert.equal(await approve.isDisabled(), true);
    await page.getByRole("button", {name: "Close dialog", exact: true}).last().click();
    await open.first().click();
    await confirm.check();
    await approve.click();
    await approve.waitFor({state: "hidden"});
    assert.deepEqual(attempts, [{bankCreditConfirmed: true}]);
    assert.deepEqual(writes, []);
  });
}

test("an interrupted guest checkout confirms existing proof without offering another payment", async (t) => {
  const { page } = await fixture(t, { mobile: true });
  let submits = 0, refreshes = 0;
  await page.route("**/api/payments/guest/submit", route => {
    submits += 1;
    return route.fulfill({ status: 410, json: { success: false, code: "CHECKOUT_TOKEN_EXPIRED", message: "Expired" } });
  });
  await page.route("**/api/payments/guest/refresh", route => {
    refreshes += 1;
    assert.deepEqual(route.request().postDataJSON(),
      { reference: "SK-FIXTURE", driveId: file.nodeId, checkoutToken: "fixture-quote" });
    return route.fulfill({ status: 409, json: { success: false, code: "CHECKOUT_ALREADY_SUBMITTED", message: "Proof already received" } });
  });
  await page.goto(origin + "/access/guest?resource=" + file.nodeId);
  await page.getByRole("button", { name: "Continue to payment · ₹9" }).click();
  await page.getByRole("button", { name: "I have paid — complete setup" }).click();
  await page.getByLabel("Full name").fill("Fixture Student");
  await page.getByLabel("Student email").fill("wrong-recipient@example.invalid");
  await page.getByLabel("Payment screenshot").setInputFiles({
    name: "proof.png", mimeType: "image/png", buffer: Buffer.from("synthetic screenshot"),
  });
  await page.getByRole("button", { name: "Submit for verification" }).click();
  await page.getByRole("heading", { name: "Proof already received" }).waitFor();
  await page.getByText(/Do not pay again/).waitFor();
  assert.equal(await page.getByRole("button", { name: "Submit for verification" }).count(), 0);
  assert.equal(await page.getByText("wrong-recipient@example.invalid", { exact: false }).count(), 0);
  assert.equal(await page.getByText("SK-FIXTURE", { exact: true }).count(), 1);
  assert.equal(await page.getByRole("link", { name: "Contact support", exact: true }).getAttribute("href"), "/contact");
  assert.equal(await page.getByRole("link", { name: "Back to library", exact: true }).getByRole("button").count(), 0);
  assert.equal(submits, 1);
  assert.equal(refreshes, 1);
  await captureEvidence(page, "guest-payment-recovery-mobile");
});

test("authenticated thumbnails fetch only in view and recheck authorization after scrolling away", async (t) => {
  const { page } = await fixture(t, { student: true, mobile: true, thumbnailFixture: true });
  let requests = 0;
  const widths = [];
  page.on("request", request => {
    const url = new URL(request.url());
    if (url.pathname === "/api/drive/files/" + fixtureId("thumb-fixture-17") + "/thumbnail") {
      requests++;
      widths.push(url.searchParams.get("width"));
    }
  });
  await page.goto(origin + "/drive/folder/" + folders[0].nodeId);
  const entitled = page.getByRole("link", { name: /Thumb 17\.pdf/ });
  await entitled.waitFor();
  assert.equal(requests, 0);
  assert.equal(await entitled.locator("img").count(), 0);
  const blocked = page.getByRole("link", { name: /Thumb 16\.pdf/ });
  const deniedResponse = page.waitForResponse(response => new URL(response.url()).pathname.endsWith("/" + fixtureId("thumb-fixture-16") + "/thumbnail") && response.status() === 402);
  await blocked.scrollIntoViewIfNeeded();
  await deniedResponse;
  assert.equal(await blocked.locator("img").count(), 0);
  await entitled.scrollIntoViewIfNeeded();
  await entitled.locator('img[src^="blob:"]').waitFor();
  assert.equal(requests, 1);
  const pixels = await entitled.locator("img").evaluate(img => img.parentElement.clientWidth * window.devicePixelRatio);
  assert.deepEqual(widths, [pixels > 0 && pixels <= 160 ? "160" : "320"]);
  await page.getByRole("heading", { name: "Year 1 Materials", exact: true }).scrollIntoViewIfNeeded();
  await entitled.locator("img").waitFor({ state: "detached" });
  await entitled.scrollIntoViewIfNeeded();
  await entitled.locator('img[src^="blob:"]').waitFor();
  assert.equal(requests, 2, "returning to the viewport fetches once under fresh server authorization");
});

test("pending thumbnail requests share only within the same session and are never retained", async () => {
  const { createThumbnailFlights } = await import("../src/utils/thumbnailFlights.mjs");
  const request = createThumbnailFlights(2);
  const sessionA = { id: "same-account" };
  const newSession = { id: "same-account" };
  let loads = 0;
  const load = () => ++loads;
  const first = request(sessionA, "/fixture", load);
  assert.equal(request(sessionA, "/fixture", load), first);
  const replacement = request(newSession, "/fixture", load);
  assert.notEqual(replacement, first);
  assert.deepEqual(await Promise.all([first, replacement]), [1, 2]);
  assert.equal(await request(sessionA, "/fixture", load), 3);
});

test("mobile Drive previews render literal UTF-8 text and raster, never offer download", async (t) => {
  const textNode = { ...file, nodeId:fixtureId("preview-csv"), name:"Practice.csv", mimeType:"text/csv", previewKind:"text" };
  const formatFixture = {node:textNode, type:"text/plain; charset=utf-8", bytes:"Topic,Score\n<em>λ</em>,9",requests:0};
  const {page} = await fixture(t,{ student:true,mobile:true,formatFixture });
  await page.goto(origin + "/drive/file/" + textNode.nodeId);
  await page.getByRole("region",{name:"File preview"}).waitFor();
  await page.getByText("<em>λ</em>,9",{exact:false}).waitFor();
  assert.equal(await page.locator("pre em").count(),0);
  assert.equal(await page.getByRole("button",{name:"Download",exact:true}).count(),0);
  await page.getByRole("button",{name:"Zoom in"}).click();
  assert.equal(await page.getByLabel("Zoom",{exact:true}).textContent(),"125%");
  assert.equal(formatFixture.requests,1);
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNQaHgAAAJEAYFxwsaxAAAAAElFTkSuQmCC","base64");
  Object.assign(formatFixture,{node:{...file,nodeId:fixtureId("preview-png"),name:"Practice.png",mimeType:"image/png",previewKind:"image"},type:"image/png",bytes:png});
  await page.goto(origin + "/drive/file/" + fixtureId("preview-png"));
  const image = page.getByRole("img",{name:"Practice.png"});
  await image.waitFor();
  await page.waitForFunction(() => [...document.images].some((img) => img.alt === "Practice.png" && img.naturalWidth > 0));
  assert.match(await image.getAttribute("src"),/^blob:/);
  assert.equal(formatFixture.requests,2);
});

test("Drive preview denies unexpected SVG, bounds oversized text, and does not fetch Office originals", async (t) => {
  const formatFixture = {node:{...file,nodeId:fixtureId("wrong-format"),name:"Preview.png",mimeType:"image/png",previewKind:"image"},type:"image/svg+xml",bytes:"<svg/>",requests:0};
  const {page} = await fixture(t,{student:true,mobile:true,formatFixture});
  await page.goto(origin + "/drive/file/" + fixtureId("wrong-format"));
  await page.getByText("This preview format is unavailable.",{exact:true}).waitFor();
  assert.equal(await page.locator('img[src^="blob:"]').count(),0);
  Object.assign(formatFixture,{node:{...file,nodeId:fixtureId("large-text"),name:"Practice.txt",mimeType:"text/plain",previewKind:"text"},type:"text/plain",bytes:"a".repeat(256*1024+1)});
  await page.goto(origin + "/drive/file/" + fixtureId("large-text"));
  await page.getByText("This file is too large to preview here.",{exact:true}).waitFor();
  Object.assign(formatFixture,{node:{...file,nodeId:fixtureId("office-doc"),name:"Practice.docx",mimeType:"application/vnd.openxmlformats-officedocument.wordprocessingml.document",previewKind:"unavailable"}});
  await page.goto(origin + "/drive/file/" + fixtureId("office-doc"));
  await page.getByText("A preview is not available for this file.",{exact:true}).waitFor();
  await page.getByText("DOCX",{exact:true}).waitFor();
  assert.equal(formatFixture.requests,2);
  assert.equal(await page.getByRole("button",{name:"Download",exact:true}).count(),0);
});

test("unsupported synthetic PDF shows useful error and no download control", async (t) => {
  const node = { ...file, nodeId: fixtureId("unsupported-pdf"), name: "Unsupported.pdf", mimeType: "application/pdf", previewKind: "pdf" };
  const formatFixture = { node, type: "application/pdf", bytes: "This synthetic fixture is not a PDF.", requests: 0 };
  const { page } = await fixture(t, { student: true, mobile: true, formatFixture });
  await page.goto(origin + "/drive/file/" + node.nodeId);
  await page.getByText("This PDF cannot be opened. Contact StudyKarle support if the file should be available.", { exact: true }).waitFor();
  assert.equal(await page.locator("[data-page-number] canvas").count(), 0);
  assert.equal(await page.getByRole("button", { name: "Download", exact: true }).count(), 0);
  assert.equal(formatFixture.requests, 1, "unsupported format does not trigger the full-preview fallback");
});

async function assertPaintedPage(page) {
  await page.locator("[data-page-number='1'] canvas").waitFor();
  // A mounted canvas can still be blank. Wait for the actual fixture pixels.
  await page.waitForFunction(() => {
    const canvas = document.querySelector("[data-page-number='1'] canvas");
    if (!canvas?.width || !canvas.height) return false;
    const ctx = canvas.getContext("2d");
    const pixel = (x, y) => ctx.getImageData(Math.floor(canvas.width*x), Math.floor(canvas.height*y), 1, 1).data;
    const [r, g, b, a] = pixel(0.5, 0.5);
    const [wr, wg, wb, wa] = pixel(0.05, 0.05);
    return r < 70 && g < 155 && b > 180 && a === 255 && Math.min(wr, wg, wb, wa) > 240;
  });
}

function samplePdf() {
  // ASCII drawing instructions keep byte offsets exact. Paint an unmistakable
  // blue center stripe with white margins and two neutral reference lines.
  const drawing = "0.1 0.3 0.9 rg 30 88 140 24 re f\n0.3 g 30 135 90 4 re f 30 60 120 4 re f\n";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Resources << >> /Contents 5 0 R >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Resources << >> /Contents 5 0 R >>",
    "<< /Length " + drawing.length + " >>\nstream\n" + drawing + "endstream",
  ];
  let output = "%PDF-1.4\n";
  const offsets = objects.map((value, index) => {
    const offset = output.length;
    output += (index + 1) + " 0 obj\n" + value + "\nendobj\n";
    return offset;
  });
  const table = output.length;
  output += "xref\n0 6\n0000000000 65535 f \n";
  offsets.forEach((offset) => { output += String(offset).padStart(10, "0") + " 00000 n \n"; });
  return output + "trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n" + table + "\n%%EOF\n";
}

test("Drive preview uses the existing PDF canvas for server-approved document derivatives", async (t) => {
  const office = [
    ["docx","application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
    ["pptx","application/vnd.openxmlformats-officedocument.presentationml.presentation"],
    ["xls","application/vnd.ms-excel"],
    ["xlsx","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
    ["native-doc","application/vnd.google-apps.document","Google Docs"],
    ["native-slide","application/vnd.google-apps.presentation","Google Slides"],
    ["native-sheet","application/vnd.google-apps.spreadsheet","Google Sheets"],
  ];
  const formatFixture = {type:"application/pdf",bytes:samplePdf(),requests:0};
  const {page} = await fixture(t,{student:true,mobile:true,formatFixture});
  for (const [extension,mimeType,badge = extension.toUpperCase()] of office) {
    formatFixture.node = {...file,nodeId:fixtureId("approved-" + extension),name:extension.startsWith("native-") ? "Practice Workbook" : "Practice."+extension,mimeType,previewKind:"pdf",previewMimeType:"application/pdf"};
    await page.goto(origin + "/drive/file/" + formatFixture.node.nodeId);
    await page.getByText(badge,{exact:true}).waitFor();
    await page.getByText(/^Page [12] of 2$/).waitFor();
    await assertPaintedPage(page);
    assert.equal(await page.getByRole("button",{name:"Download",exact:true}).count(),0);
  }
  assert.equal(formatFixture.requests,office.length);
});

for (const mobile of [false, true]) {
  test(`approved synthetic PDF viewer on ${mobile ? "mobile" : "desktop"} offers no download control`, async (t) => {
    const formatFixture = {
      node: { ...file, name: "Synthetic Study Notes.pdf", previewKind: "pdf", previewMimeType: "application/pdf" },
      type: "application/pdf", bytes: samplePdf(), requests: 0,
    };
    const { page } = await fixture(t, { student: true, mobile, formatFixture });
    await page.goto(origin + "/drive/file/" + file.nodeId);
    await page.getByText(/^Page [12] of 2$/).waitFor();
    await assertPaintedPage(page);
    assert.equal(await page.getByRole("button", { name: "Download", exact: true }).count(), 0);
    assert.equal(await page.getByRole("link", { name: "Download", exact: true }).count(), 0);
    assert.equal(formatFixture.requests, 1);
    await captureEvidence(page, `approved-pdf-${mobile ? "mobile" : "desktop"}`);
  });
}

test("only exact approved original cover art can yield a first-party srcset", async () => {
  const { approvedCardCover, cardVisual } = await import("../src/utils/catalogCardVisuals.mjs");
  const file = { nodeId: "synthetic", kind: "file", mimeType: "application/pdf" };
  const entry = { approval: "independent-public-artwork", mimeType: file.mimeType, asset: "original-coa.1234abcd" };
  const manifest = { synthetic: entry };
  const art = approvedCardCover(file, manifest);
  assert.equal(art.src, "/catalog/covers/original-coa.1234abcd-320.webp");
  assert.equal(art.srcSet, "/catalog/covers/original-coa.1234abcd-160.webp 160w, /catalog/covers/original-coa.1234abcd-320.webp 320w");
  assert.equal(approvedCardCover(file), null, "shipping production manifest has no real authorized covers yet");
  for (const override of [{ protected: true }, { held: true }, { kind: "payment" }, { mimeType: "text/plain" }, { nodeId: "__proto__" }]) {
    assert.equal(approvedCardCover({ ...file, ...override }, manifest), null);
  }
  for (const update of [{ approval: "private-document-page" }, { asset: "https://res.cloudinary.com/bad.webp" }, { asset: "../xxx" }]) {
    assert.equal(approvedCardCover(file, { synthetic: { ...entry, ...update } }), null);
  }
  for (const [mime, kind] of [["application/pdf", "pdf"], ["text/plain", "document"], ["text/csv", "table"], ["image/webp", "image"], ["application/vnd.google-apps.presentation", "slides"], ["unknown", "file"]]) {
    assert.equal(cardVisual(mime).kind, kind);
  }
});

test("public thumbnail negotiates an approved width locally and falls back if delivery fails", async (t) => {
  const path = "/resource/" + file.nodeId + "/" + file.slug;
  const modifiedTime = "2026-12-16T12:00:00.000Z";
  const resource = { node: { ...file, modifiedTime, hasCdnThumbnail: true }, ancestors: [], seo: {
    path, heading: file.name, title: file.name + " | StudyKarle",
    description: "Original public practice.", accessNotice: "Protected files require approved StudyKarle access.",
  } };
  for (const fail of [false, true]) {
    const { page } = await fixture(t, { mobile: true, resource, rootMode: fail ? "broken-thumbnail" : undefined });
    const requests = [];
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (url.pathname.endsWith("/thumbnail")) requests.push(url);
    });
    await page.goto(origin + path);
    const image = page.locator("article img");
    await image.scrollIntoViewIfNeeded();
    await page.waitForFunction((fail) => {
      const img = document.querySelector("article img");
      if (!img?.complete || img.naturalWidth === 0) return false;
      return fail
        ? !img.hasAttribute("srcset") && img.currentSrc.endsWith("/catalog-thumbnail.svg")
        : img.hasAttribute("srcset") && new URL(img.currentSrc).pathname.endsWith("/thumbnail");
    }, fail);
    assert.equal(requests.length, 1, "only one viewport variant was requested");
    assert.equal(requests[0].origin, origin);
    assert.equal(requests[0].searchParams.get("source"), modifiedTime);
    assert.ok(["160", "320"].includes(requests[0].searchParams.get("width")));
    assert.equal(await image.getAttribute("referrerpolicy"), "no-referrer");
    if (fail) {
      assert.equal(await image.getAttribute("src"), "/catalog-thumbnail.svg");
      assert.equal(await image.getAttribute("srcset"), null);
    } else {
      assert.match(await image.getAttribute("srcset"), /width=160 160w, .*width=320 320w$/);
    }
    assert.equal(await page.getByRole("link", { name: "Open File", exact: true }).getAttribute("href"),
      "/access/guest?resource=" + file.nodeId);
  }
});

test("private Search and Saved covers request only eligible visible rows, using the no-legacy lane", async (t) => {
  const { page } = await fixture(t, { student: true, mobile: true, listThumbnails: true });
  const urls = [];
  page.on("request", request => {
    if (new URL(request.url()).pathname.endsWith("/thumbnail")) urls.push(new URL(request.url()));
  });
  await page.goto(origin + "/search?q=private");
  const offscreen = page.getByRole("heading", { name: "Private result 19.pdf" });
  await offscreen.waitFor();
  assert.equal(urls.some(url => url.pathname.endsWith("/" + fixtureId("list-19") + "/thumbnail")), false);
  const offscreenFetch = page.waitForResponse(response => new URL(response.url()).pathname.endsWith("/" + fixtureId("list-19") + "/thumbnail"));
  await offscreen.scrollIntoViewIfNeeded();
  await offscreenFetch;
  assert.equal(urls.some(url => [0, 1].some(i => url.pathname.endsWith("/" + fixtureId("list-" + i) + "/thumbnail"))), false);
  assert.ok(urls.every(url => url.searchParams.get("source") === "private"));
  const savedFetch = page.waitForResponse(response => new URL(response.url()).pathname.endsWith("/" + fixtureId("saved-private") + "/thumbnail"));
  await page.goto(origin + "/saved");
  await savedFetch;
  const savedImage = page.locator('img[src^="blob:"]');
  await savedImage.waitFor();
  assert.equal(await savedImage.evaluate(img => img.decode().then(() => img.naturalWidth)), 160);
  await page.getByRole("heading", { name: "Saved unenrolled.pdf" }).scrollIntoViewIfNeeded();
  assert.equal(urls.some(url => url.pathname.endsWith("/" + fixtureId("saved-unenrolled") + "/thumbnail")), false);
  assert.ok(urls.every(url => url.searchParams.get("source") === "private"));
});

test("visible approved guest raster retries temporary contention without using authenticated PDF endpoints", async (t) => {
  const { page } = await fixture(t, { mobile: true, rootMode: "owner-thumbnail" });
  const requests=[];
  page.on("request", request=>{
    const path=new URL(request.url()).pathname;
    if (path.includes("/files/") && /\/(thumbnail|preview|download)$/.test(path)) requests.push(path);
  });
  let attempts=0;
  await page.route("**/api/public/library/files/"+file.nodeId+"/thumbnail*", route=>{
    if(++attempts===1) return route.fulfill({status:429,headers:{"Retry-After":"15","X-Studykarle-Thumbnail-Deferred":"1"},contentType:"image/svg+xml",body:'<svg xmlns="http://www.w3.org/2000/svg"/>'});
    return route.fulfill({contentType:"image/webp",body:Buffer.from("UklGRiQAAABXRUJQVlA4TBcAAAAvn8APAAdQyMJ0rf9hABLC//1SRP9TfwA=", "base64")});
  });
  await page.route(origin + "/explore", async route=>{
    const response=await route.fetch();
    return route.fulfill({response,headers:{...response.headers(),"content-security-policy":"img-src 'self' data:"}});
  });
  await page.goto(origin + "/explore");
  const card=page.getByRole("link",{name:/Fixture Notes\.pdf/});
  await card.scrollIntoViewIfNeeded();
  await card.locator('img[src^="data:image/webp;base64,"]').waitFor({timeout:22000});
  await page.waitForFunction(() => Array.from(document.querySelectorAll('img[src^="data:image/webp;base64,"]')).some(img=>img.complete&&img.naturalWidth>0));
  assert.equal(attempts,2);
  assert.equal(await card.getAttribute("href"),"/access/guest?resource="+file.nodeId);
  assert.deepEqual(requests,Array(2).fill("/api/public/library/files/"+file.nodeId+"/thumbnail"));
});

test("approved signed-in cards load only the public raster across preview decisions", async t => {
  for (const role of ["unpaid", "entitled", "admin"]) {
    const { page } = await fixture(t, { mobile: true, viewerRole: role === "admin" ? "admin" : "student" });
    const requests = [];
    await page.route("**/api/drive/nodes/*", route => route.fulfill({ json: { success: true, data: {
      node: folders[0], ancestors: [], folders: [],
      files: [{ ...file, canPreview: role !== "unpaid", hasGuestThumbnail: true }],
    } } }));
    await page.route("**/api/**/files/*/thumbnail*", route => {
      requests.push(new URL(route.request().url()).pathname);
      return route.fulfill({ contentType: "image/webp; charset=binary",
        body: Buffer.from("UklGRiQAAABXRUJQVlA4TBcAAAAvn8APAAdQyMJ0rf9hABLC//1SRP9TfwA=", "base64") });
    });
    await page.goto(origin + "/drive/folder/" + folders[0].nodeId);
    const card = page.getByRole("link", { name: /Fixture Notes\.pdf/ });
    await card.scrollIntoViewIfNeeded({timeout:5000});
    const img = card.locator('img[src^="data:image/webp;base64,"]');
    assert.equal(await img.evaluate(i => i.decode().then(() => i.naturalWidth), undefined, {timeout:5000}), 160);
    assert.deepEqual(requests, ["/api/public/library/files/" + file.nodeId + "/thumbnail"]);
  }
});

test("unpaid Search and Saved show approved rasters without private receipts", async t => {
  const {page} = await fixture(t, {student:true, mobile:true});
  const row = {...file, source:"drive", title:file.name, driveId:file.nodeId,
    hasGuestThumbnail:true, canPreview:false, hasPrivateThumbnail:false};
  await page.route("**/api/search?*", route => route.fulfill({
    json:{success:true,data:[row],meta:{total:1,totalPages:1}},
  }));
  await page.route("**/api/saved", route => route.fulfill({json:{success:true,data:{notes:[],files:[row]}}}));
  const urls = [];
  await page.route("**/api/**/files/*/thumbnail*", route => {
    urls.push(new URL(route.request().url()).pathname);
    return route.fulfill({contentType:"image/webp",body:Buffer.from("UklGRiQAAABXRUJQVlA4TBcAAAAvn8APAAdQyMJ0rf9hABLC//1SRP9TfwA=", "base64")});
  });
  for (const path of ["/search?q=fixture", "/saved"]) {
    await page.goto(origin + path);
    const img = page.locator('img[src^="data:image/webp;base64,"]');
    assert.equal(await img.evaluate(i => i.decode().then(() => i.naturalWidth), undefined, {timeout:7000}), 160);
  }
  assert.deepEqual(urls, Array(2).fill("/api/public/library/files/" + file.nodeId + "/thumbnail"));
});


test("guest search uses the same approved raster as signed-in search and a safe fallback for other PDFs", async t => {
  const approved = {...file, source:"drive", title:file.name, hasGuestThumbnail:true, canPreview:false, hasPrivateThumbnail:false};
  const other = {...file, nodeId:fixtureId("unapproved-search-pdf"), name:"Unapproved fixture.pdf", hasGuestThumbnail:false};
  const imageBytes = Buffer.from("UklGRiQAAABXRUJQVlA4TBcAAAAvn8APAAdQyMJ0rf9hABLC//1SRP9TfwA=", "base64");
  const expected = "data:image/webp;base64," + imageBytes.toString("base64");
  const expectedPath = "/api/public/library/files/" + file.nodeId + "/thumbnail";
  for (const role of ["guest", "unpaid", "entitled", "admin"]) {
    const {page} = await fixture(t, {mobile:true, viewerRole:role === "admin" ? "admin" : role === "guest" ? "guest" : "student"});
    const requests = [];
    await page.route("**/api/public/library/search?*", route => route.fulfill({
      json:{success:true,data:{items:[approved,other]}},
    }));
    await page.route("**/api/search?*", route => route.fulfill({
      json:{success:true,data:[{...approved,canPreview:role === "admin" || role === "entitled"}],meta:{total:1,totalPages:1}},
    }));
    await page.route("**/api/**/files/*/thumbnail*", route => {
      requests.push(new URL(route.request().url()).pathname);
      return route.fulfill({contentType:"image/webp",body:imageBytes});
    });
    await page.goto(origin + (role === "guest" ? "/explore/search?q=fixture" : "/search?q=fixture"));
    const img = page.locator('img[src^="data:image/webp;base64,"]');
    await img.waitFor();
    assert.equal(await img.evaluate(i => i.decode().then(() => i.naturalWidth)),160);
    assert.equal(await img.getAttribute("src"),expected);
    if (role === "guest") {
      const fallback = page.locator("li").filter({hasText:other.name}).locator('img[src="/catalog-thumbnail.svg"]');
      await fallback.waitFor();
      await fallback.scrollIntoViewIfNeeded();
      assert.ok(await fallback.isVisible(), "fallback must be visible");
      const decoded = await fallback.evaluate(async image => {
        await image.decode();
        return image.complete && image.naturalWidth > 0 && image.naturalHeight > 0;
      });
      assert.equal(decoded, true, "the local SVG must decode; its intrinsic pixel dimensions may vary by browser");
    }
    assert.deepEqual(requests,[expectedPath]);
  }
});


test("complete homepage is readable and styled without JavaScript", { timeout: 30000 }, async (t) => {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
  t.after(() => context.close());
  await context.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  await page.goto(origin + "/", { timeout: 15000 });
  assert.equal(await page.locator('header').count(), 1);
  assert.equal(await page.locator('footer').count(), 1);
  assert.ok(await page.getByRole("heading", { name: "Engineering Notes, PYQs and Study Materials" }).isVisible());
  assert.ok(await page.getByRole("link", { name: /Get Started/ }).isVisible());
  assert.equal(await page.getByRole("link", { name: /Get Started/ }).getAttribute("href"), "/explore");
  // Avoid evaluating JavaScript in a JS-disabled Firefox document. Verify
  // the actual static asset through Playwright request instead.
  const hero = page.getByRole("img", { name: "StudyKarle student illustration" });
  const src = await hero.getAttribute("src");
  assert.ok(src && src.startsWith("/assets/"));
  const image = await context.request.get(origin + src, { timeout: 10000 });
  assert.ok(image.ok());
  assert.match(image.headers()["content-type"], /image\/webp/);
});

test("homepage cold load and refresh retain the same DOM through delayed hydration", { timeout: 45000 }, async (t) => {
  const { page } = await fixture(t, { mobile: true });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (message.type() === "error" && /hydrat|did not match|server html|Minified React error/i.test(message.text())) {
      errors.push(message.text());
    }
  });
  let release;
  let gate;
  await page.route("**/assets/*.js", async route => {
    await gate;
    return route.continue();
  });
  for (const reload of [false, true]) {
    gate = new Promise(resolve => { release = resolve; });
    try {
      await (reload ? page.reload({ waitUntil: "commit" }) : page.goto(origin + "/", { waitUntil: "commit" }));
      const heading = page.getByRole("heading", { name: "Engineering Notes, PYQs and Study Materials" });
      await heading.waitFor({ state: "visible" });
      assert.ok(await page.getByRole("link", { name: /Get Started/ }).isVisible());
      assert.equal(await page.getByText("Loading StudyKarle", { exact: true }).count(), 0);
      // A DOM property survives hydration but not a createRoot replacement.
      await heading.evaluate(node => { node.__staticHomepageHeading = true; });
      const session = page.waitForResponse(response => new URL(response.url()).pathname === "/api/auth/me");
      release();
      await session;
      await page.getByRole("button", { name: "Toggle menu" }).click();
      assert.ok(await page.getByRole("link", { name: "Login / Signup", exact: true }).isVisible());
      assert.equal(await heading.evaluate(node => node.__staticHomepageHeading), true);
      assert.equal(await page.getByText("Loading StudyKarle", { exact: true }).count(), 0);
    } finally {
      release();
    }
  }
  assert.deepEqual(errors, []);
});
