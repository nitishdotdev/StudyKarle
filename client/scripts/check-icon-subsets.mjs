import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { publicSymbolNames, materialSymbolClass } from "../src/utils/publicMaterialSymbols.mjs";

const read = (path) => readFileSync(new URL(path, import.meta.url));
const manifest = JSON.parse(read("./icon-subsets.json"));
const source = read("../public/fonts/" + manifest.source.file);
const blob = createHash("sha1").update("blob " + source.length + "\0").update(source).digest("hex");
assert.equal(blob, manifest.source.gitBlob, "review source-font change before regeneration");
const css = read("../src/index.css").toString();
for (const [scope, asset] of Object.entries(manifest.scopes)) {
  assert.deepEqual(asset.names, [...new Set(asset.names)].sort(), scope + " names must be unique and sorted");
  assert.ok(asset.names.every((name) => /^[a-z][a-z0-9_]*$/.test(name)), scope + " has an invalid name");
  assert.equal(createHash("sha256").update(read("../public/fonts/" + asset.file)).digest("hex"), asset.sha256);
  assert.ok(css.includes("/fonts/" + asset.file), scope + " is not declared in CSS");
}
assert.deepEqual(publicSymbolNames, manifest.scopes.public.names);
for (const name of [...publicSymbolNames, "visibility_off", "unknown_runtime_value"]) {
  assert.equal(materialSymbolClass(name), publicSymbolNames.includes(name)
    ? "material-symbols-outlined material-symbols-public" : "material-symbols-outlined");
}
const selector = css.match(/\[data-explore-icons="subset"\] \.material-symbols-outlined:is\(([^)]*)\)\s*\{/);
assert.ok(selector, "keep the catalog CSS scoped to the opted-in wrapper");
const catalogNames = selector[1].trim().split(",").map((name) => {
  const match = name.trim().match(/^\[data-catalog-symbol="([a-z0-9_]+)"\]$/);
  assert.ok(match, "each catalog CSS arm must match an exact name");
  return match[1];
});
assert.deepEqual(catalogNames, manifest.scopes.catalog.names);
console.log("Icon manifest, fonts, exact scoped selectors and original-font fallback verified");
