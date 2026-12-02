// Property-based checks for fuzzy search ranking (fast-check, fixed seed).
// Soundness: a hit is labelled "fuzzy" only when its true edit distance is within
// the allowed budget. Completeness: for short inputs (within the Levenshtein
// window) a hit within budget is never left unranked.

const test = require("node:test");
const assert = require("node:assert/strict");
const fc = require("fast-check");

const ranking = require("../src/services/searchRanking");

const SEED = 20261201;
const ALPHABET = ["a", "b", "c", " "];

// Reference edit distance: plain full dynamic programming, no clipping.
function referenceDistance(a, b) {
  const m = a.length;
  const n = b.length;
  let prev = [];
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    const curr = [i];
    for (let j = 1; j <= n; j++) {
      const cost = a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    prev = curr;
  }
  return prev[n];
}

function allowedBudget(q, title) {
  const maxLen = Math.max(q.length, title.length);
  return maxLen <= 12 ? 2 : 3;
}

// Near-neighbour pairs: a shared base string with substitutions anywhere, including
// past the first 48 characters, so near-matches occur at every length.
// Half the bases are long (49 to 70 characters) because fast-check biases lengths small.
const baseArb = fc
  .oneof(
    { weight: 1, arbitrary: fc.array(fc.constantFrom(...ALPHABET), { minLength: 1, maxLength: 24 }) },
    { weight: 1, arbitrary: fc.array(fc.constantFrom(...ALPHABET), { minLength: 49, maxLength: 70 }) }
  )
  .map(function (chars) {
    return chars.join("");
  });
// Edit positions favour the tail (past the 48-character window) so that pairs which
// agree on the window but differ after it are generated often.
const positionArb = fc.oneof(
  { weight: 1, arbitrary: fc.integer({ min: 0, max: 69 }) },
  { weight: 2, arbitrary: fc.integer({ min: 48, max: 69 }) }
);
const editsArb = fc.array(fc.tuple(positionArb, fc.constantFrom(...ALPHABET)), { maxLength: 16 });

function applyEdits(base, edits) {
  const chars = base.split("");
  edits.forEach(function (edit) {
    if (edit[0] < chars.length) chars[edit[0]] = edit[1];
  });
  return chars.join("");
}

const pairArb = fc
  .tuple(baseArb, editsArb, editsArb)
  .map(function (t) {
    return [applyEdits(t[0], t[1]), applyEdits(t[0], t[2])];
  });

// Known gap, not fixed: levenshtein() measures only the first 48 characters of each
// string, so a long pair that agrees on that prefix can be labelled "fuzzy" with a
// true distance above the budget. Minimized counterexample: see the regression test below.
test("fuzzy label implies the true edit distance is within the allowed budget (known gap: todo)", { todo: "prefix-only Levenshtein window; counterexample recorded, not fixed" }, function () {
  fc.assert(
    fc.property(pairArb, function (pair) {
      const query = pair[0];
      const title = pair[1];
      const q = ranking.normalizeSearchText(query);
      const t = ranking.normalizeSearchText(title);
      fc.pre(q.length > 0 && t.length > 0);
      const hit = ranking.scoreSearchHit(query, { title, kind: "file", path: "", description: "" });
      if (hit.reason !== "fuzzy") return true;
      const d = referenceDistance(q, t);
      return d > 0 && d <= allowedBudget(q, t);
    }),
    { seed: SEED, numRuns: 2000 }
  );
});

test("short inputs within budget are never left unranked (completeness)", function () {
  const shortPairArb = fc
    .tuple(
      fc.array(fc.constantFrom(...ALPHABET), { minLength: 1, maxLength: 24 }),
      fc.array(fc.constantFrom(...ALPHABET), { minLength: 1, maxLength: 24 })
    )
    .map(function (t) {
      return [t[0].join(""), t[1].join("")];
    });
  fc.assert(
    fc.property(shortPairArb, function (pair) {
      const query = pair[0];
      const title = pair[1];
      const q = ranking.normalizeSearchText(query);
      const t = ranking.normalizeSearchText(title);
      fc.pre(q.length > 0 && t.length > 0 && q !== t);
      fc.pre(t.indexOf(q) === -1 && q.indexOf(t) === -1);
      const hit = ranking.scoreSearchHit(query, { title, kind: "file", path: "", description: "" });
      if (hit.reason !== null) return true;
      return referenceDistance(q, t) > allowedBudget(q, t);
    }),
    { seed: SEED, numRuns: 2000 }
  );
});

test("regression: long strings beyond the window are not reported as fuzzy (known gap: todo)", { todo: "prefix-only Levenshtein window; not fixed. A window-based fix changes rank for long-name typos (fuzzy 25 to tokens 20), so it needs a decision on the length cap" }, function () {
  // Minimized counterexample from the soundness property (fixed seed). Only the first
  // 48 characters are measured, so the pair is reported as fuzzy. Both normalized
  // strings are 50 characters and the full edit distance is 4, against a budget of 3.
  const query = "a".repeat(50);
  const title = "b " + "a".repeat(46) + " c";
  assert.equal(referenceDistance(ranking.normalizeSearchText(query), ranking.normalizeSearchText(title)), 4);
  const hit = ranking.scoreSearchHit(query, { title, kind: "file", path: "", description: "" });
  assert.notEqual(hit.reason, "fuzzy");

  // Second example: the first 48 characters are close but the full distance is 13.
  const query2 = "z" + "a".repeat(47) + "q".repeat(12);
  const title2 = "a".repeat(48) + "w".repeat(12);
  const hit2 = ranking.scoreSearchHit(query2, { title: title2, kind: "file", path: "", description: "" });
  assert.notEqual(hit2.reason, "fuzzy");
});
