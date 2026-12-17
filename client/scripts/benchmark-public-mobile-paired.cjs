const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const origin = { baseline: "http://127.0.0.1:4174", candidate: "http://127.0.0.1:4175" };
const fonts = { baseline: "/fonts/material-symbols-outlined.woff2", candidate: "/fonts/material-symbols-catalog-v1.woff2" };
const ua = "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const routes = ["baseline", "candidate", "candidate", "baseline", "baseline", "candidate"];
const folders = Array.from({ length: 4 }, (_, i) => ({
  nodeId: "fixture-year-" + (i + 1), name: "Year " + (i + 1) + " Materials",
  kind: "folder", academicYear: i + 1, slug: "year-" + (i + 1) + "-materials",
}));
async function one(browser, key) {
  const context = await browser.newContext({ viewport: { width: 390,height: 844 }, userAgent: ua,
    deviceScaleFactor: 3, isMobile: true, hasTouch: true, locale: "en-IN", serviceWorkers: "block" });
  try {
    const failures = [];
    await context.route("**/*", async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.origin !== origin[key] || req.method() !== "GET") return route.abort();
      if (url.pathname === "/api/auth/me") return route.fulfill({ status: 401,
        json: { success: false, message: "Authentication required" } });
      if (url.pathname === "/api/public/library") return route.fulfill({
        json: { success: true, data: { node: { name: "Academic library" }, folders, files: [], ancestors: [] } }
      });
      if (url.pathname === "/api/csrf-token") return route.fulfill({ json: { success:true, data:{csrfToken:"local-fixture"} } });
      if (url.pathname.startsWith("/api/") || /analytics|speed-insights|\/_vercel\//i.test(url.pathname)) return route.abort();
      return route.continue();
    });
    await context.addInitScript(() => {
      window.__paired = { lcp: null, cls: 0, tasks: [] };
      if (PerformanceObserver.supportedEntryTypes.includes("longtask")) new PerformanceObserver(list => {
        for (const e of list.getEntries()) window.__paired.tasks.push([e.startTime, e.duration]);
      }).observe({type:"longtask",buffered:true});
      let first = 0, last = 0, current = 0;
      new PerformanceObserver((entries) => {
        for (const e of entries.getEntries()) window.__paired.lcp = e.startTime;
      }).observe({ type: "largest-contentful-paint", buffered: true });
      new PerformanceObserver((entries) => {
        for (const e of entries.getEntries()) {
          if (e.hadRecentInput) continue;
          if (!first || e.startTime-last > 1000 || e.startTime-first > 5000) { first=e.startTime; current=0; }
          last=e.startTime;
          current+=e.value;
          window.__paired.cls=Math.max(window.__paired.cls,current);
        }
      }).observe({ type: "layout-shift", buffered: true });
    });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.setCacheDisabled",{ cacheDisabled:true });
    await cdp.send("Emulation.setCPUThrottlingRate",{ rate:4 });
    page.on("requestfailed", (q) => {
      const x = new URL(q.url());
      if (x.origin === origin[key] && !/analytics|speed-insights|\/_vercel\//i.test(x.pathname) && /\.(woff2|js|css|webp)$/.test(x.pathname)) failures.push(x.pathname);
    });
    const started = page.waitForResponse((r) => r.url() === origin[key]+fonts[key] && r.ok());
    const response = await page.goto(origin[key]+"/explore", { waitUntil:"load", timeout:25000 });
    assert.equal(response?.status(),200);
    const folder = page.getByRole("heading",{name:"Year 1 Materials",exact:true});
    await folder.waitFor();
    const icon = folder.locator("xpath=ancestor::a[1]").locator(".material-symbols-outlined").first();
    await icon.waitFor();
    await started;
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(2500);
    const result = await icon.evaluate((e) => {
      const range=document.createRange();
      range.selectNodeContents(e);
      const style=getComputedStyle(e), n=performance.getEntriesByType("navigation")[0];
      const resources=performance.getEntriesByType("resource").filter(x=>x.name.startsWith(location.origin+"/"));
      const fcp=performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? null, end=performance.now();
      const blockingMs=fcp && PerformanceObserver.supportedEntryTypes.includes("longtask")
        ? Math.round(window.__paired.tasks.reduce((sum,[start,duration]) => sum + Math.max(0,Math.min(start+duration,end)-Math.max(start+50,fcp)),0)) : null;
      return {
        lcp:window.__paired.lcp, cls:window.__paired.cls, fcp, blockingMs, totalTransferBytes:n.transferSize+resources.reduce((sum,x)=>sum+x.transferSize,0),
        totalEncodedBytes:n.encodedBodySize+resources.reduce((sum,x)=>sum+x.encodedBodySize,0),
        fonts: resources.filter(x=>new URL(x.name).pathname.endsWith(".woff2"))
          .map(x=>({path:new URL(x.name).pathname,transfer:x.transferSize,encoded:x.encodedBodySize})),
        iconFamily:style.fontFamily, iconAdvanceEm:range.getBoundingClientRect().width/parseFloat(style.fontSize),
        ariaHidden:e.getAttribute("aria-hidden"), overflow:document.documentElement.scrollWidth-innerWidth,
      };
    });
    assert.deepEqual(failures,[]);
    assert.ok(result.lcp > 0 && result.fcp > 0);
    assert.ok(result.overflow <= 1);
    assert.equal(result.ariaHidden,"true");
    assert.ok(result.iconAdvanceEm >= .7 && result.iconAdvanceEm <= 1.3);
    assert.ok(result.iconFamily.includes(key==="baseline"?"Material Symbols Outlined":"Material Symbols Catalog"));
    assert.deepEqual(result.fonts.map(f=>f.path),[fonts[key]]);
    assert.ok(result.fonts[0].encoded > 0 && result.fonts[0].transfer >= result.fonts[0].encoded);
    return result;
  } finally { await context.close(); }
}
(async()=>{
  const browser=await chromium.launch();
  try {
    console.log(JSON.stringify({paired:true, browser:browser.version(), viewport:"390x844 DPR3", cpu:4,
      transport:"loopback same execution; browser cache off, one unmeasured warmup each, ABBAAB measured",
      observation:"2.5s after validated catalog fixture/icon/font; no third parties or live API", blockingMetric:"FCP-to-observation-end over-50ms tasks; not Lighthouse TBT", order:routes}));
    await one(browser,"baseline");await one(browser,"candidate");
    for(let i=0;i<routes.length;i++)console.log(JSON.stringify({lane:routes[i],sample:i+1,...await one(browser,routes[i])}));
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
