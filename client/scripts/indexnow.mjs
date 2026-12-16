import { writeFile } from "node:fs/promises";
import { subjectCodeFinderPath } from "../src/content/aktu-subject-codes.mjs";

const site = "https://www.studykarle.me";
const key = process.env.INDEXNOW_KEY;
const [mode, ...paths] = process.argv.slice(2);
const validKey = typeof key === "string" && /^[A-Za-z0-9-]{8,128}$/.test(key);
const publicPage = /^\/(?:|explore|features|how-it-works|about|contact|privacy|terms|(?:explore\/f|resource)\/[A-Za-z0-9_-]{1,200}\/[a-z0-9-]{1,100})$/;
const retiredGuide = "/aktu-study-guide";

if (mode === "--build-key" && key) {
  if (!validKey) throw new Error("INDEXNOW_KEY must be 8 to 128 letters, digits or hyphens");
  await writeFile(new URL(`../dist/${key}.txt`, import.meta.url), key);
} else if (mode === "--dry-run" || mode === "--submit") {
  const notifyRetiredGuide = paths.includes("--retired-guide");
  const publicPaths = paths.filter((path) => path !== "--retired-guide");
  if ((!publicPaths.length && !notifyRetiredGuide) || publicPaths.some((path) => path !== subjectCodeFinderPath && !publicPage.test(path))) {
    throw new Error("Pass changed canonical public paths without query strings or fragments");
  }
  const urlList = [...new Set(publicPaths)].map((path) => site + path);
  if (notifyRetiredGuide) urlList.push(site + retiredGuide);
  if (urlList.length > 10_000) throw new Error("IndexNow accepts at most 10,000 URLs per request");

  if (mode === "--dry-run") {
    console.log(urlList.join("\n"));
  } else {
    if (notifyRetiredGuide) {
      const retired = await fetch(site + retiredGuide, {
        redirect: "manual",
        signal: AbortSignal.timeout(15_000),
      });
      if (retired.status !== 404 && retired.status !== 410) {
        throw new Error("The retired guide must return HTTP 404 or 410 directly on the production host");
      }
    }
    if (!validKey) throw new Error("Set INDEXNOW_KEY to the key published on the production host");
    const keyLocation = `${site}/${key}.txt`;
    const verification = await fetch(keyLocation, { redirect: "error", signal: AbortSignal.timeout(15_000) });
    if (!verification.ok || (await verification.text()).trim() !== key) {
      throw new Error("IndexNow key file could not be verified on the production host");
    }

    const response = await fetch("https://api.indexnow.org/indexnow", {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ host: new URL(site).host, key, keyLocation, urlList }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error("IndexNow returned HTTP " + response.status);
    console.log(`IndexNow accepted the request for ${urlList.length} URL(s), HTTP ${response.status}`);
  }
} else if (mode !== "--build-key") {
  throw new Error("Use --build-key, --dry-run or --submit");
}
