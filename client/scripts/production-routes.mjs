import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const file = new URL("../vercel.json", import.meta.url);
export const origin = readFileSync(new URL("./production-origin.txt", import.meta.url), "utf8").trim();
const paths = new Map([
  ["/api/(.*)", "/api/$1"],
  ["/sitemap.xml", "/seo/sitemap.xml"],
  ["/seo/sitemap.xml", "/seo/sitemap.xml"],
  ["/academic/:collection", "/seo/academic/:collection"],
  ["/explore/f/:id/:slug", "/seo/folder/:id/:slug"],
  ["/resource/:id/:slug", "/seo/resource/:id/:slug"],
]);

export function routes(config, target = origin, generate = false) {
  if (!["https://studykarle-backend.onrender.com", "https://studykarle-backend-4ppc.onrender.com", "https://api.studykarle.me"].includes(target)) {
    throw new Error("Unapproved production origin");
  }
  const pending = new Map(paths);
  const result = structuredClone(config);
  for (const rule of result.rewrites) {
    if (/^\/(?![\\/])/.test(rule.destination) && !rule.has) {
      if (pending.has(rule.source)) throw new Error("Unexpected fallback before backend");
      continue;
    }
    const suffix = pending.get(rule.source);
    if (!suffix || rule.has?.length !== 1 || rule.has[0].type !== "host" ||
        rule.has[0].value !== "^(www\\.)?studykarle\\.me$" || rule.missing ||
        (!generate && rule.destination !== target + suffix)) {
      throw new Error("Review production rewrite for " + rule.source);
    }
    rule.destination = target + suffix;
    pending.delete(rule.source);
  }
  if (pending.size) throw new Error("Missing production rewrite");
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const config = JSON.parse(readFileSync(file));
  const next = routes(config, origin, process.argv[2] === "--write");
  if (process.argv[2] === "--write") writeFileSync(file, JSON.stringify(next, null, 2) + "\n");
}
