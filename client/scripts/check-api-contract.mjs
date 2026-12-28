import { routes, origin } from "./production-routes.mjs";
import { readFileSync } from "node:fs";
import { UUID_CACHE_VERSION } from "../src/utils/recentResources.js";

export async function checkApi(api, request = fetch, frontend = origin) {
  routes(JSON.parse(readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8")));
  const endpoint = frontend.replace(/\/$/, "") + "/api";
  if (!["", "/api", endpoint, "https://studykarle.me/api"].includes(api || "")) {
    throw new Error("Review the production API target before promotion");
  }
  const response = await request(endpoint + "/health", {
    redirect: "error", cache: "no-store", signal: AbortSignal.timeout(60000)
  });
  if (!response.ok) throw new Error("Production API unavailable");
  const { data, success } = await response.json();
  if (success !== true || data?.status !== "ok" ||
      response.headers.get("X-StudyKarle-Contract") !== UUID_CACHE_VERSION + ";checkout=3;uploads=1") {
    throw new Error("Production API contract mismatch. Verify the backend release before promoting the client.");
  }
}

if (process.env.VERCEL_ENV === "production" && process.argv[1] === new URL(import.meta.url).pathname) {
  const { loadEnv } = await import("vite");
  await checkApi(loadEnv("production", process.cwd()).VITE_API_URL);
}
