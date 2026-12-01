process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test_secret_change_me";
process.env.COOKIE_NAME = "community_test_session";
// Authorization cases share one client IP; keep the per-IP limit out of their way.
process.env.COMMUNITY_UPLOAD_RATE_LIMIT_MAX = "1000";
process.env.GOOGLE_DRIVE_FOLDER_ID = "academic-library";
process.env.GOOGLE_COMMUNITY_REVIEW_FOLDER_ID = "quarantine";

const assert = require("node:assert/strict");
const { before, after, test } = require("node:test");

const submissions = [];
const uploads = [];
const users = {
  "1": { id: 1, role: "student" },
  "2": { id: 2, role: "admin" },
  "3": { id: 3, role: "student", token_version: 1 },
  "4": { id: 4, role: "student", must_change_password: true, temporary_password_expires_at: "2099-01-01T00:00:00Z" },
};
const folderChecks = [];
let safeFolder = true;

const dbPath = require.resolve("../src/config/db");
function communityTable(name) {
  assert.equal(name, "community_submissions");
  return {
    insert(values) {
      const row = { ...values, id: submissions.length + 1 };
      submissions.push(row);
      return { returning: async () => [row] };
    },
    where(criteria) {
      const matches = () => submissions.filter((row) =>
        row.id === Number(criteria.id) && (criteria.status === undefined || row.status === criteria.status));
      return {
        first: async () => matches()[0],
        update(patch) {
          return {
            returning: async () => {
              const found = matches();
              for (const row of found) Object.assign(row, patch);
              return found;
            },
          };
        },
        del: async () => {
          const found = matches();
          for (const row of found) submissions.splice(submissions.indexOf(row), 1);
          return found.length;
        },
      };
    },
  };
}
communityTable.fn = { now: () => new Date() };
require.cache[dbPath] = { exports: communityTable };

const drivePath = require.resolve("../src/services/driveService");
require.cache[drivePath] = {
  exports: {
    async assertPrivateReviewFolder(folder, library) {
      folderChecks.push([folder, library]);
      if (!safeFolder) throw new Error("Quarantine is inside the academic library");
    },
    async uploadFile(buffer, filename, mime, parent) {
      uploads.push({ filename, mime, parent });
      return { driveFileId: "private-fixture-" + uploads.length };
    },
    async streamFile(id, response) {
      assert.match(id, /^private-fixture-/);
      response.send(Buffer.from("%PDF-test"));
    },
  },
};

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

async function submit({ user, title = "Discrete mathematics", contents = "%PDF-test", mime = "application/pdf" } = {}) {
  const csrfResponse = await fetch(origin + "/api/csrf-token");
  const csrf = (await csrfResponse.json()).data.csrfToken;
  const form = new FormData();
  form.set("title", title);
  if (contents !== null) form.set("file", new Blob([contents], { type: mime }), "notes.pdf");
  const cookies = [csrfResponse.headers.get("set-cookie").split(";")[0]];
  if (user) cookies.push(session(user));
  return fetch(origin + "/api/community-submissions", {
    method: "POST",
    headers: { cookie: cookies.join("; "), "x-csrf-token": csrf, "x-requested-with": "XMLHttpRequest" },
    body: form,
  });
}

test("anonymous upload is rejected with 401 before anything is stored", async () => {
  const count = uploads.length;
  const submissionCount = submissions.length;
  const response = await submit();
  assert.equal(response.status, 401);
  assert.equal(uploads.length, count);
  assert.equal(submissions.length, submissionCount);
});

test("student upload stores quarantine metadata without exposing the Drive ID", async () => {
  const response = await submit({ user: 1 });
  assert.equal(response.status, 201);
  assert.deepEqual((await response.json()).data, { id: submissions.length, status: "pending" });
  assert.equal(submissions.at(-1).user_id, 1);
  assert.deepEqual(folderChecks.at(-1), ["quarantine", "academic-library"]);
  assert.equal(uploads.at(-1).parent, "quarantine");
});

test("missing-account and revoked sessions are rejected with 401", async () => {
  for (const user of [99, 3]) {
    const count = uploads.length;
    const submissionCount = submissions.length;
    const response = await submit({ user });
    assert.equal(response.status, 401);
    assert.equal(uploads.length, count);
    assert.equal(submissions.length, submissionCount);
  }
});

test("authenticated non-student roles are rejected with 403", async () => {
  const count = uploads.length;
  const response = await submit({ user: 2 });
  assert.equal(response.status, 403);
  assert.equal(uploads.length, count);
});

test("a valid temporary session still requires a password change", async () => {
  const count = uploads.length;
  const response = await submit({ user: 4 });
  assert.equal(response.status, 403);
  assert.equal(uploads.length, count);
});

test("invalid titles, missing files and mismatched media never reach Drive", async () => {
  const count = uploads.length;
  for (const input of [{ title: " " }, { contents: null }, { contents: "<html>" }, { mime: "image/png" }]) {
    const response = await submit({ user: 1, ...input });
    assert.equal(response.status, 400);
  }
  assert.equal(uploads.length, count);
});

test("an unsafe review folder fails closed before storing either file or submission", async () => {
  const count = uploads.length;
  safeFolder = false;
  try {
    assert.equal((await submit({ user: 1 })).status, 503);
    assert.equal(uploads.length, count);
    assert.equal(submissions.length, count);
  } finally {
    safeFolder = true;
  }
});

test("review and download require administrator authorization", async () => {
  for (const suffix of ["", "/1/download"]) {
    const url = origin + "/api/admin/community-submissions" + suffix;
    assert.equal((await fetch(url)).status, 401);
    assert.equal((await fetch(url, { headers: { cookie: session(1) } })).status, 403);
  }
  const response = await fetch(origin + "/api/admin/community-submissions/1/download", { headers: { cookie: session(2) } });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-disposition"), /^attachment/);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal(await response.text(), "%PDF-test");
});
