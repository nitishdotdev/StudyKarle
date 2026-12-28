import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const origin = readFileSync(new URL("./production-origin.txt", import.meta.url), "utf8").trim();
export const frontendOrigin = process.env.STUDYKARLE_FRONTEND_ORIGIN || origin;
export const workerFirstPaths = [
  "/api", "/api/*", "/sitemap.xml", "/seo/sitemap.xml",
  "/academic/*", "/explore/f/*", "/resource/*", "/robots.txt",
  "/explore/search", "/community-upload", "/feedback", "/change-password",
  "/login", "/signup", "/forgot-password", "/auth/*", "/dashboard", "/drive",
  "/drive/*", "/notes/*", "/search", "/saved", "/profile", "/access",
  "/access/guest", "/admin", "/admin/*",
];

export function routes(config, target = origin) {
  if (target !== "https://studykarle-backend-4ppc.onrender.com") {
    throw new Error("Unapproved production origin");
  }
  if (config.main !== "worker/index.mjs" || config.assets?.directory !== "./dist" ||
      config.assets?.binding !== "ASSETS" ||
      JSON.stringify(config.assets?.run_worker_first) !== JSON.stringify(workerFirstPaths)) {
    throw new Error("Cloudflare Worker routing does not match the reviewed production routes");
  }
  return config;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const config = JSON.parse(readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8"));
  routes(config, origin);
}
