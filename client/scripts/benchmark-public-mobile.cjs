const assert = require("node:assert/strict");
const { chromium } = require("playwright");

// Explicitly bounded, production public-only navigation. No saved browser
// state, auth headers, cookies, private endpoints, or analytics.
const origin = "https://www.studykarle.me";
const routes = [
  { path: "/", ready: (page) => page.getByRole("img", { name: "StudyKarle student illustration" }) },
  { path: "/explore", ready: (page) => page.getByRole("heading", { level: 1 }).first() },
  { path: "/explore/f/1Kc5mrfKnJMuySP2pLy86taQ2DOv5YdGi/coa", ready: (page) => page.getByRole("heading", { level: 1 }).first() },
];
const allowedApi = (path) => path === "/api/public/library" ||
  /^\/api\/public\/library\/(nodes|files)\/[A-Za-z0-9_-]+(?:\/thumbnail)?$/.test(path);
const allowedPage = (path) => path === "/login" || routes.some((route) => route.path === path);
const subsetFont = "/fonts/material-symbols-public-v1.woff2";
const fullFont = "/fonts/material-symbols-outlined.woff2";
const allowedStatic = (path) => path.startsWith("/assets/") || path === "/resource-app.js" ||
  /^\/[A-Za-z0-9._/-]+\.(svg|webp|png|ico|woff2)$/.test(path);
const allowed = (url) => url.origin === origin &&
  (allowedPage(url.pathname) || allowedStatic(url.pathname) || allowedApi(url.pathname));
const ua = "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

async function run() {
  const browser = await chromium.launch();
  try {
    console.log(JSON.stringify({
      method: "Mobile Chromium lab, not field Core Web Vitals",
      browser: browser.version(), viewport: "390x844", dpr: 3,
      node: process.version, cpuSlowdown: 4, network: "default GitHub runner egress, no bandwidth shaping",
      repetitions: 3, blockingMetric: "FCP-to-observation-end long-task blocking time; not Lighthouse TBT", cache: "fresh isolated contexts; HTTP cache disabled by interception",
      blocking: "third-party, telemetry, private APIs, and all writes blocked; auth/me simulated signed-out",
      utc: new Date().toISOString(),
    }));
    for (let pass = 1; pass <= 3; pass++) {
      for (const route of routes) {
        const context = await browser.newContext({
          viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true,
          hasTouch: true, userAgent: ua, locale: "en-IN", serviceWorkers: "block",
        });
        try {
          let requests = 0;
          const failures = [];
          await context.route("**/*", async (intercept) => {
            const request = intercept.request();
            const url = new URL(request.url());
            if (url.origin === origin && url.pathname === "/api/auth/me" && request.method() === "GET") {
              return intercept.fulfill({ status: 401, json: { success: false, message: "Authentication required" } });
            }
            if (request.method() !== "GET" || !allowed(url)) return intercept.abort();
            if (++requests > 55) return intercept.abort();
            const headers = { ...request.headers() };
            delete headers.cookie;
            delete headers.authorization;
            await intercept.continue({ headers });
          });
          await context.addInitScript(() => {
            window.__studykarleLab = { lcp: null, clsWindow: 0, shifts: [], milestones: {}, tasks: [] };
            const lab = window.__studykarleLab;
            let first = 0, last = 0, total = 0;
            const round = (n) => Math.round(n);
            const box = (r) => [round(r.x), round(r.y), round(r.width), round(r.height)];
            const clean = (node) => {
              if (!(node instanceof Element)) return null;
              const id = /^[A-Za-z][\w-]{0,32}$/.test(node.id) ? "#" + node.id : "";
              const classes = Array.from(node.classList).filter(c => /^[A-Za-z][\w-]{0,38}$/.test(c)).slice(0, 4);
              return node.tagName.toLowerCase() + id + classes.map(c => "." + c).join("");
            };
            const milestone = () => {
              const root = document.getElementById("root");
              if (document.querySelector("#root > main > nav[aria-label='Primary']") && !lab.milestones.fallback)
                lab.milestones.fallback = round(performance.now());
              if (root && !root.querySelector("h1") && !lab.milestones.noHeading)
                lab.milestones.noHeading = round(performance.now());
              if (document.querySelector('img[alt="StudyKarle student illustration"]') && !lab.milestones.heroInDom)
                lab.milestones.heroInDom = round(performance.now());
            };
            new MutationObserver(milestone).observe(document, { childList: true, subtree: true });
            if (PerformanceObserver.supportedEntryTypes.includes("longtask")) {
              new PerformanceObserver((entries) => {
                for (const task of entries.getEntries()) lab.tasks.push([task.startTime, task.duration]);
              }).observe({ type: "longtask", buffered: true });
            }
            new PerformanceObserver((entries) => {
              for (const entry of entries.getEntries()) {
                lab.lcp = { ms: entry.startTime, element: entry.element?.tagName ?? null,
                  url: entry.url?.startsWith(location.origin) ? new URL(entry.url).pathname : null };
              }
            }).observe({ type: "largest-contentful-paint", buffered: true });
            new PerformanceObserver((entries) => {
              for (const entry of entries.getEntries()) {
                if (entry.hadRecentInput) continue;
                if (!first || entry.startTime - last > 1000 || entry.startTime - first > 5000) {
                  first = entry.startTime;
                  total = 0;
                }
                last = entry.startTime;
                total += entry.value;
                if (lab.shifts.length < 12 && entry.value >= 0.001) lab.shifts.push({
                  ms: round(entry.startTime), value: Number(entry.value.toFixed(4)),
                  sources: entry.sources.map(({node, previousRect, currentRect}) => ({
                    node: clean(node), parent: clean(node?.parentElement), from: box(previousRect), to: box(currentRect)
                  }))
                });
                lab.clsWindow = Math.max(lab.clsWindow, total);
              }
            }).observe({ type: "layout-shift", buffered: true });
          });
          const page = await context.newPage();
          const cdp = await context.newCDPSession(page);
          await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
          page.on("requestfailed", (request) => {
            const url = new URL(request.url());
            if (allowed(url) && request.method() === "GET") failures.push([request.resourceType(), url.pathname, request.failure()?.errorText]);
          });
          page.on("response", (response) => {
            const url = new URL(response.url());
            if (allowed(url) && response.status() >= 400) failures.push([response.request().resourceType(), url.pathname, response.status()]);
          });
          const response = await page.goto(origin + route.path, { waitUntil: "load", timeout: 20000 });
          assert.equal(response?.status(), 200);
          await route.ready(page).waitFor({ timeout: 12000 });
          await page.getByRole("heading", { level: 1 }).first().waitFor({ timeout: 8000 });
          // Fixed observation tail after the rendered route is known ready.
          await page.waitForTimeout(2500);
          const metrics = await page.evaluate(() => {
            const nav = performance.getEntriesByType("navigation")[0];
            const fcp = performance.getEntriesByName("first-contentful-paint")[0];
            const firstParty = performance.getEntriesByType("resource").filter((entry) => entry.name.startsWith(location.origin));
            const end = performance.now();
            const lab = window.__studykarleLab;
            const blockingMs = fcp && PerformanceObserver.supportedEntryTypes.includes("longtask")
              ? Math.round(lab.tasks.reduce((sum, [start, duration]) =>
                sum + Math.max(0, Math.min(start + duration, end) - Math.max(start + 50, fcp.startTime)), 0)) : null;
            const fonts = firstParty.filter(entry => new URL(entry.name).pathname.endsWith(".woff2"))
              .map(entry => ({ path: new URL(entry.name).pathname, bytes: entry.transferSize }));
            return { ttfb: nav.responseStart, fcp: fcp?.startTime ?? null, lcp: lab.lcp, blockingMs, fonts,
              clsWindow: window.__studykarleLab.clsWindow, shifts: window.__studykarleLab.shifts,
              milestones: window.__studykarleLab.milestones, observedMs: Math.round(performance.now()),
              viewport: [innerWidth, innerHeight], overflow: document.documentElement.scrollWidth-innerWidth,
              firstPartyTransferBytes: nav.transferSize + firstParty.reduce((sum, entry) => sum + entry.transferSize, 0),
              largestPublicAssets: firstParty.filter(entry => new URL(entry.name).pathname.startsWith("/assets/"))
                .sort((a,b) => b.transferSize-a.transferSize).slice(0,3).map(e => [new URL(e.name).pathname,e.transferSize]) };
          });
          console.log(JSON.stringify({ path: route.path, pass, requests, failures, ...metrics }));
          assert.deepEqual(failures, [], "first-party failures invalidate a sample");
          assert.ok(metrics.fcp > 0 && metrics.lcp?.ms > 0, "missing paint metrics");
          assert.ok(metrics.overflow <= 1, "mobile horizontal overflow");
          if (route.path === "/") {
            assert.ok(metrics.fonts.some(font => font.path === subsetFont && font.bytes > 0));
            assert.ok(!metrics.fonts.some(font => font.path === fullFont), "home fetched full font before interaction");
          }
          if (pass === 3 && route.path === "/") {
            const menu = page.getByRole("button", { name: "Toggle menu", exact: true });
            await menu.click();
            assert.equal(await menu.getAttribute("aria-expanded"), "true");
            await page.evaluate(() => document.fonts.ready);
            const hasFullAfterMenu = await page.evaluate((font) =>
              performance.getEntriesByType("resource").some(entry => new URL(entry.name).pathname === font), fullFont);
            assert.equal(hasFullAfterMenu, false, "menu fetched the full font");
            const response = page.waitForResponse(res => new URL(res.url()).pathname === fullFont && res.ok());
            await page.goto(origin + "/login", { waitUntil: "load", timeout: 20000 });
            const show = page.getByRole("button", { name: "Show password", exact: true });
            await show.waitFor();
            await response;
            await page.evaluate(() => document.fonts.ready);
            await show.click();
            const symbol = page.getByRole("button", { name: "Hide password", exact: true }).locator(".material-symbols-outlined");
            assert.equal((await symbol.textContent()).trim(), "visibility_off");
            const font = await symbol.evaluate(el => getComputedStyle(el).fontFamily);
            assert.match(font, /Material Symbols Outlined/);
            const bytes = await page.evaluate((font) =>
              performance.getEntriesByType("resource").find(e => new URL(e.name).pathname === font)?.transferSize ?? null, fullFont);
            assert.ok(bytes > 0, "cold login full-font transfer missing");
            console.log(JSON.stringify({ interaction: "signed-out", menuExpanded: true, menuLoadedFull: false,
              loginFont: fullFont, fontBytes: bytes, passwordToggle: "visibility_off", signedIn: false }));
          }
        } finally {
          await context.close();
        }
      }
    }
  } finally {
    await browser.close();
  }
}
run().catch((error) => { console.error(error); process.exitCode = 1; });
