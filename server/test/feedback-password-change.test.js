process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test_secret_change_me";
process.env.COOKIE_NAME = "feedback_test_session";
// Small IP budget so the rate-limit regression (BR-07) can be reached in this file.
process.env.PUBLIC_RATE_LIMIT_MAX = "10";

// Regression for I-022: a student who must change a temporary password must not
// be able to submit feedback. Enforcement comes from middleware/authenticate.js,
// which every protected route runs before its handler.

const assert = require("node:assert/strict");
const { before, after, test } = require("node:test");

const inserted = [];
const users = {
  "1": { id: 1, role: "student", token_version: 0 },
  "2": { id: 2, role: "admin", token_version: 0 },
  "4": { id: 4, role: "student", token_version: 0, must_change_password: true, temporary_password_expires_at: "2099-01-01T00:00:00Z" },
  "5": { id: 5, role: "student", token_version: 0, must_change_password: true, temporary_password_expires_at: "2000-01-01T00:00:00Z" },
};

const dbPath = require.resolve("../src/config/db");
function feedbackTable(name) {
  assert.equal(name, "feedback");
  return {
    insert(values) {
      const row = { ...values, id: inserted.length + 1 };
      inserted.push(row);
      return { returning: async () => [row] };
    },
  };
}
feedbackTable.fn = { now: () => new Date() };
require.cache[dbPath] = { exports: feedbackTable };
require.cache[require.resolve("../src/models/userModel")] = {
  exports: { findById: async (id) => users[id] },
};

const jwt = require("jsonwebtoken");
const app = require("../src/app");
let listener;
let origin;

before(async () => {
  listener = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => listener.once("listening", resolve).once("error", reject));
  origin = "http://127.0.0.1:" + listener.address().port;
});

after(async () => {
  if (listener) await new Promise((resolve) => listener.close(resolve));
});

function session(user) {
  return process.env.COOKIE_NAME + "=" + jwt.sign({ sub: String(user), tv: 0 }, process.env.JWT_SECRET);
}

async function postFeedback({ user, message = "The notes index is hard to scan." } = {}) {
  const csrfResponse = await fetch(origin + "/api/csrf-token");
  const csrf = (await csrfResponse.json()).data.csrfToken;
  const cookies = [csrfResponse.headers.get("set-cookie").split(";")[0]];
  if (user) cookies.push(session(user));
  return fetch(origin + "/api/feedback", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      cookie: cookies.join("; "),
      "x-csrf-token": csrf,
      "x-requested-with": "XMLHttpRequest",
    },
    body: JSON.stringify({ message }),
  });
}

test("anonymous feedback is rejected with 401 and nothing is stored", async () => {
  const count = inserted.length;
  assert.equal((await postFeedback()).status, 401);
  assert.equal(inserted.length, count);
});

test("a temporary-password student cannot submit feedback", async () => {
  const count = inserted.length;
  const response = await postFeedback({ user: 4 });
  assert.equal(response.status, 403);
  assert.match(await response.text(), /PASSWORD_CHANGE_REQUIRED/);
  assert.equal(inserted.length, count);
});

test("an expired temporary password is rejected with 401 and nothing is stored", async () => {
  const count = inserted.length;
  assert.equal((await postFeedback({ user: 5 })).status, 401);
  assert.equal(inserted.length, count);
});

test("an admin cannot submit feedback through the student route", async () => {
  const count = inserted.length;
  assert.equal((await postFeedback({ user: 2 })).status, 403);
  assert.equal(inserted.length, count);
});

test("a student with a settled password can still submit feedback", async () => {
  const count = inserted.length;
  const response = await postFeedback({ user: 1 });
  assert.equal(response.status, 201);
  assert.equal(inserted.length, count + 1);
  assert.equal(inserted.at(-1).user_id, 1);
});

// Regression for BR-07: the IP limiter runs before authentication, so anonymous
// feedback submissions are throttled (429) rather than only rejected (401).
test("anonymous feedback is rate-limited by IP before authentication", async () => {
  const count = inserted.length;
  const statuses = [];
  for (let i = 0; i < 20; i++) statuses.push((await postFeedback()).status);
  assert.ok(statuses.includes(429), "expected a 429 once the IP budget is spent: " + statuses.join(","));
  assert.ok(statuses.every((s) => s === 401 || s === 429), "unexpected status: " + statuses.join(","));
  assert.equal(inserted.length, count);
});
