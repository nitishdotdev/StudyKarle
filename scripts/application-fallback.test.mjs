import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const filter = fileURLToPath(new URL("./application-fallback.jq", import.meta.url));
const live = { version_id: "daccf6a2-4e7a-4c01-94f1-4d15157deb71", percentage: 100 };
const old = { ...live, version_id: "f6057311-0ce2-4506-a914-b3016bdf24ea" };
const response = (...versions) => ({ success: true, result: { deployments: [{ versions }] } });

test("only the qualified single-version deployment is accepted", () => {
  for (const [payload, expected] of [
    [response(live), 0],
    [response(old), 1],
    [response({ ...live, version_id: "14f75b32-6b78-41e1-8e0f-78ef183877c3" }), 1], // v10
    [response({ ...live, percentage: 99 }), 1],
    [response(live, { ...old, percentage: 0 }), 1],
    [response(), 1],
    [{}, 1],
    [{ ...response(live), success: false }, 1],
    [{ ...response(live), success: "false" }, 1],
    [{ success: true, result: { deployments: [
      { versions: [old] }, { versions: [live] },
    ] } }, 1],
  ]) {
    const result = spawnSync("jq", ["-e", "-f", filter], { input: JSON.stringify(payload) });
    assert.equal(result.status, expected, JSON.stringify(payload));
  }
});

test("the production workflow checks main and traffic before deploying", () => {
  const workflow = readFileSync(new URL("../.github/workflows/application-release.yml", import.meta.url), "utf8");
  assert.match(workflow, /github\.event\.workflow_run\.head_sha == github\.sha/);
  assert.ok(workflow.includes("'[application-release]'"));
  assert.match(workflow, /set -eo pipefail[\s\S]*commits\/main[\s\S]*"\$GITHUB_SHA"[\s\S]*\/deployments" \|\n +jq -e -f \.\.\/scripts\/application-fallback\.jq\n +unset GH_TOKEN\n +npx .* deploy /);
});
