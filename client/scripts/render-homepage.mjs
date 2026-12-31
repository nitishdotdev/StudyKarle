import { build } from "vite";
import react from "@vitejs/plugin-react";
import { access, mkdtemp, rm } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join } from "node:path";

// Compile only the public homepage for Node. Keep this temporary server
// bundle out of dist, the Worker upload, and the browser dependency graph.
export async function buildHomepage() {
  const client = fileURLToPath(new URL("../", import.meta.url));
  const temporary = await mkdtemp(join(client, "node_modules", ".homepage-prerender-"));
  try {
    await build({
      root: client,
      configFile: false,
      publicDir: false,
      mode: "production",
      plugins: [react()],
      build: {
        ssr: "src/entry-homepage.jsx",
        outDir: temporary,
        copyPublicDir: false,
        rollupOptions: { output: { entryFileNames: "homepage.mjs" } },
      },
    });
    const { renderHomepage } = await import(pathToFileURL(join(temporary, "homepage.mjs")).href);
    const year = new Date().getFullYear();
    const markup = renderHomepage(year);
    // Fail closed on a server/client asset naming mismatch: never publish a
    // prerendered hero whose URLs do not exist in the browser build.
    const assets = [...new Set(markup.match(/\/assets\/[^\s"',<>]+/g) || [])];
    for (const asset of assets) {
      await access(new URL("." + asset, new URL("../dist/", import.meta.url)));
    }
    return { markup, year };
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}
