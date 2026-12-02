// Regression: an exact or prefix match must not be dropped because many other
// matches sort alphabetically before it. Drive search fetches candidates in
// name order, capped at 200, before ranking. Runs against a dedicated
// studykarle_course_test_* PostgreSQL database.

if (process.env.DATABASE_URL || !/^studykarle_course_test_[a-z0-9_]+$/i.test(process.env.DB_NAME || "")) {
  throw new Error("Run against a dedicated studykarle_course_test_ database");
}
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "search_candidate_order_jwt_secret_tests_only";

const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");

const db = require("../src/config/db");
const { searchLibrary } = require("../src/services/searchService");

const PREFIX = "srch-order-";
// Names that sort before "notes" and all contain it: they fill the 200-row cap alone.
const FILLER_COUNT = 250;

const user = { id: null, role: "student" };

before(async function () {
  const userRow = await db("users").insert({
    name: "Search Order Test",
    email: "search-order-" + Date.now() + "@example.com",
    role: "student",
  }).returning("*");
  user.id = userRow[0].id;

  const rows = [];
  for (let i = 0; i < FILLER_COUNT; i++) {
    rows.push(file(PREFIX + "filler-" + String(i).padStart(4, "0"), "aa notes row " + i));
  }
  rows.push(file(PREFIX + "exact", "notes"));
  rows.push(file(PREFIX + "prefix", "notes guide for OS"));
  await db("drive_nodes").insert(rows);
});

after(async function () {
  await db("drive_nodes").where("drive_id", "like", PREFIX + "%").del();
  if (user.id) await db("users").where({ id: user.id }).del();
  await db.destroy();
});

function file(driveId, name) {
  return {
    drive_id: driveId,
    parent_drive_id: null,
    name: name,
    mime_type: "application/pdf",
    kind: "file",
    depth: 1,
    path: name,
    size_bytes: 1024,
  };
}

test("an exact file-name match is returned even when 250 earlier-sorting matches exist", async function () {
  const { items, meta } = await searchLibrary(user, "notes", {});
  const titles = items.map((hit) => hit.title);
  assert.ok(titles.includes("notes"), "exact match 'notes' was excluded; first hits: " + titles.slice(0, 5).join(" | "));
  assert.equal(titles[0], "notes", "exact match should rank first, got: " + titles[0]);
  assert.ok(meta.total >= 2, "both the exact and prefix matches are reachable");
});

test("a prefix match is returned even when earlier-sorting matches fill the cap", async function () {
  const { items } = await searchLibrary(user, "notes", {});
  const titles = items.map((hit) => hit.title);
  assert.ok(titles.includes("notes guide for OS"), "prefix match was excluded");
});
