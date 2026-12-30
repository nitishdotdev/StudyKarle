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

test("fuzzy label implies the true edit distance is within the allowed budget", function () {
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

test("regression: reject false fuzzy matches beyond the former 48-character window", function () {
  // Previously only the first 48 characters were measured.
  // Both strings are 50 characters and the full edit distance is 4, against a budget of 3.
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

test("full-length suggestions agree with the reference distance across the band edges", function () {
  const word = fc.array(fc.constantFrom("a", "b", "c"), { minLength: 4, maxLength: 100 })
    .map(chars => chars.join(""));
  fc.assert(fc.property(word, fc.integer({ min: -4, max: 4 }), fc.nat(), (q, delta, index) => {
    const start = index % (q.length + 1);
    const title = q.slice(0, start) + "x".repeat(Math.max(0, delta)) +
      q.slice(start + Math.max(0, -delta));
    const distance = referenceDistance(q, title);
    const expected = distance > 0 && distance <= allowedBudget(q, title) ? title : null;
    assert.equal(ranking.suggestCorrection(q, [title]), expected);
  }), { seed: SEED, numRuns: 2000 });
  const query = "a".repeat(100);
  const title = "a".repeat(99) + "b";
  assert.equal(ranking.scoreSearchHit(query, { title }).reason, "fuzzy");
  assert.equal(ranking.suggestCorrection(query, [query + "xyz"]), query + "xyz");
  assert.equal(ranking.suggestCorrection(query, [query + "xyzw"]), null);
});

test("ranking preserves ties and identity without rescoring in the comparator", function () {
  let reads = 0;
  // Force every hit through description matching to count scoring passes.
  const hits = Object.freeze(["OS Lab", "OS", "OS Lab", "OS Map", "Unrelated"].map(title =>
    Object.freeze({ title, get description() { reads++; return title === "Unrelated" ? "" : "systems"; } })
  ));
  for (const query of ["systems", "os"]) {
    const ranked = ranking.sortSearchHits(hits, query);
    if (query === "systems") assert.equal(reads, hits.length);
    assert.equal(ranked.length, 4);
    [1, 0, 2, 3].forEach((source, index) => assert.equal(ranked[index], hits[source]));
  }
});
