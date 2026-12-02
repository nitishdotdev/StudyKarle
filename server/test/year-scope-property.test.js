// Property-based checks for Year 1 to Year 4 folder classification (fast-check, fixed seed).
// Invariant: a Year folder is recognised under any case and separator decoration, and a
// file is protected whenever a Year folder is an ancestor, however deep it sits.
// The paywall depends on these properties, so the classifier is also checked for
// spellings it does not recognise (see the todo test at the end).

const test = require("node:test");
const assert = require("node:assert/strict");
const fc = require("fast-check");

const yearScope = require("../src/services/yearScopeService");

const SEED = 20261201;

// Canonical spellings that the classifier is documented to accept, per year.
const SPELLINGS = {
  1: ["year 1", "year1", "1st year", "first year", "y1"],
  2: ["year 2", "year2", "2nd year", "second year", "y2"],
  3: ["year 3", "year3", "3rd year", "third year", "y3"],
  4: ["year 4", "year4", "4th year", "fourth year", "y4"],
};

const SEPARATORS = [" ", "-", "_", "  ", " - ", "__"];

// Random case decoration: each character independently upper or lower case.
function caseArb(text) {
  return fc
    .array(fc.boolean(), { minLength: text.length, maxLength: text.length })
    .map((flags) => text.split("").map((ch, i) => (flags[i] ? ch.toUpperCase() : ch.toLowerCase())).join(""));
}

const yearFolderArb = fc
  .integer({ min: 1, max: 4 })
  .chain((year) =>
    fc.constantFrom(...SPELLINGS[year]).chain((spelling) =>
      caseArb(spelling).map((cased) => ({ year, name: cased }))
    )
  );

// A decorated "Year N" name built from separators, which the classifier normalizes.
const separatedYearArb = fc
  .integer({ min: 1, max: 4 })
  .chain((year) =>
    fc.constantFrom(...SEPARATORS).chain((sep) =>
      caseArb("year" + sep + year).map((cased) => ({ year, name: cased }))
    )
  );

const noiseSegmentArb = fc
  .array(fc.constantFrom("DSA", "Thermo", "Notes", "Unit 2", "Lab", "Sem 1"), { minLength: 1, maxLength: 1 })
  .map((a) => a[0]);

test("canonical year spellings classify to their year under any case", function () {
  fc.assert(
    fc.property(yearFolderArb, ({ year, name }) => {
      return yearScope.classifyYearFolder(name) === year;
    }),
    { seed: SEED, numRuns: 1000 }
  );
});

test("separator and whitespace decoration does not change the classification", function () {
  fc.assert(
    fc.property(separatedYearArb, ({ year, name }) => {
      assert.equal(yearScope.classifyYearFolder(name), year, name);
      assert.equal(
        yearScope.classifyYearFolder(name),
        yearScope.classifyYearFolder(yearScope.normalizeName(name))
      );
      return true;
    }),
    { seed: SEED, numRuns: 1000 }
  );
});

test("a file below a Year folder is protected at any depth, by path or by ancestors", function () {
  fc.assert(
    fc.property(
      yearFolderArb,
      fc.array(noiseSegmentArb, { minLength: 0, maxLength: 5 }),
      fc.array(noiseSegmentArb, { minLength: 0, maxLength: 5 }),
      ({ name }, before, after) => {
        const segments = before.concat([name], after);
        const path = segments.join("/") + "/Notes.pdf";
        const byPath = yearScope.isProtectedNode({ kind: "file", name: "Notes.pdf", path, ancestors: [] });
        const byAncestors = yearScope.isProtectedNode({
          kind: "file",
          name: "Notes.pdf",
          path: "",
          ancestors: segments.map((s) => ({ name: s })),
        });
        assert.equal(byPath, true, path);
        assert.equal(byAncestors, true, path);
        return true;
      }
    ),
    { seed: SEED, numRuns: 1000 }
  );
});

test("a folder outside the Year scope is not protected by its name alone", function () {
  fc.assert(
    fc.property(noiseSegmentArb, (name) => {
      assert.equal(yearScope.classifyYearFolder(name), null);
      assert.equal(yearScope.isProtectedNode({ kind: "folder", name, path: name, ancestors: [] }), false);
      return true;
    }),
    { seed: SEED, numRuns: 200 }
  );
});

// Known gap, not fixed: zero-padded spellings such as "Year 01" are not classified, so a
// file under such a folder is not protected by the Year scope. Minimized counterexample:
// classifyYearFolder("Year 01") returns null and isProtectedNode returns false for
// "Year 01/DSA/OS.pdf" with ancestors ["Year 01", "DSA"]. This sits in the access gate
// (payment/entitlement area), so it is recorded and not changed here.
test("zero-padded Year folder names are classified (known gap: todo)", { todo: "fail-open in the Year-scope gate; not fixed (payment/access area)" }, function () {
  fc.assert(
    fc.property(fc.integer({ min: 1, max: 4 }), (year) => {
      return yearScope.classifyYearFolder("Year 0" + year) === year;
    }),
    { seed: SEED, numRuns: 50 }
  );
});
