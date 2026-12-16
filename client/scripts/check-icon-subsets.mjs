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
for (const [scope, wrapper, attribute] of [
  ["catalog", 'data-explore-icons="subset"', "data-catalog-symbol"],
  ["search", 'data-explore-icons="search"', "data-catalog-symbol"],
  ["login", 'data-form-icons="login"', "data-input-symbol"],
]) {
  const start = "[" + wrapper + "] .material-symbols-outlined:is(";
  const sections = css.split(start);
  assert.equal(sections.length, 2, scope + " requires one exact scoped rule");
  const arms = sections[1].split(")")[0].trim().split(",").map((part) => part.trim());
  assert.deepEqual(arms, manifest.scopes[scope].names.map((name) => "[" + attribute + '="' + name + '"]'));
}
console.log("Icon manifest, fonts, exact scoped selectors and original-font fallback verified");
