// Optional local-only mode of benchmark-discovery. Uses Playwright from the test environment.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const express = require("express");
const rateLimit = require("express-rate-limit");
const { once } = require("node:events");

module.exports = async function savedBrowser(api, cookie, dist, count) {
  const files = express();
  files.use("/api", (req, res) => { req.url = req.originalUrl; api(req, res); });
  // Two warmups and twenty measured navigations per isolated server.
  files.get("/saved", rateLimit({ windowMs: 60000, max: 30 }), (_, res) => res.sendFile(path.resolve(dist, "index.html")));
  files.use(express.static(path.resolve(dist)));
  const server = files.listen(0, "127.0.0.1");
  let browser;
  try {
    await once(server, "listening");
    const origin = "http://127.0.0.1:" + server.address().port;
    browser = await chromium.launch({ executablePath: process.env.STUDYKARLE_CHROMIUM_PATH });
    const times = [];
    for (let i = -2; i < 20; i++) {
      const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, serviceWorkers: "block" });
      await ctx.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
      await ctx.addCookies([{ name: "studykarle_token", value: cookie, url: origin, httpOnly: true }]);
      const page = await ctx.newPage();
      const apiCalls = [];
      page.on("response", res => {
        const url = new URL(res.url());
        if (url.pathname.startsWith("/api/")) apiCalls.push([url.pathname, res.status()]);
      });
      const start = performance.now();
      await page.goto(origin + "/saved", { waitUntil: "commit" });
      await page.waitForFunction(n => Array.from(document.querySelectorAll("h3"))
        .filter(h => h.textContent.startsWith("Discovery ") && h.offsetHeight > 0).length === n, count);
      const elapsed = performance.now() - start;
      assert.equal(apiCalls.filter(([url, status]) => url === "/api/saved" && status === 200).length, 1);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      if (i >= 0) times.push(elapsed);
      if (i === 0) console.log(JSON.stringify({ apiCalls }));
      await ctx.close();
    }
    times.sort((a,b) => a-b);
    console.log(JSON.stringify({ journey: "saved", samples: times.length, p50: times[9], p95: times[18], max: times[19] }));
  } finally {
    if (browser) await browser.close();
    server.closeAllConnections();
    server.close();
  }
};
