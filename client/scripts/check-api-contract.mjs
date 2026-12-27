import { readFileSync } from "node:fs";
import { UUID_CACHE_VERSION } from "../src/utils/recentResources.js";

export async function checkApi(api, request = fetch) {
  const rewrites = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url))).rewrites;
  const target = rewrites.find(rule => rule.source === "/api/(.*)")?.destination;
  const endpoint = "https://studykarle-backend.onrender.com/api";
  if (target !== endpoint + "/$1" || !["", "/api", endpoint, "https://studykarle.me/api"].includes(api || "")) {
    throw new Error("Review the production API target before promotion");
  }
  const response = await request(endpoint + "/health", {
    redirect: "error", cache: "no-store", signal: AbortSignal.timeout(60000)
  });
  if (!response.ok) throw new Error("Production API unavailable");
  const { data, success } = await response.json();
  if (success !== true || data?.status !== "ok" || data.resourceIdentity !== UUID_CACHE_VERSION ||
      data.checkoutVersion !== 3 || data.uploadOperations !== true) {
    throw new Error("Production API contract mismatch. Verify the backend release before promoting the client.");
  }
}

if (process.env.VERCEL_ENV === "production" && process.argv[1] === new URL(import.meta.url).pathname) {
  const { loadEnv } = await import("vite");
  await checkApi(loadEnv("production", process.cwd()).VITE_API_URL);
}
