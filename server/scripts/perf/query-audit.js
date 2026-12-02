// Query and Drive-call audit for StudyKarle server workflows.
// Usage: node audit.js <serverDir> <outJson>
// Real Express app, real knex against a LOCAL throwaway PostgreSQL
// (DB_HOST must be 127.0.0.1). Only the googleapis Drive client is replaced by
// a call-counting stub; no network calls to Google are possible from here.
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");

const serverDir = path.resolve(process.argv[2]);
const outFile = path.resolve(process.argv[3]);

if (!["127.0.0.1", "localhost"].includes(process.env.DB_HOST)) {
  throw new Error("Refusing to run: DB_HOST must be localhost");
}
if (process.env.DATABASE_URL) {
  throw new Error("Refusing to run: DATABASE_URL is set");
}

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test_secret_change_me";
process.env.COOKIE_NAME = "studykarle_token";
process.env.GOOGLE_DRIVE_FOLDER_ID = "root-folder";
process.env.PAYMENT_UPI_ID = "studykarle@oksbi";
process.env.PAYMENT_PAYEE_NAME = "StudyKarle";
process.env.PAYMENT_ACCESS_ENDS_AT = "2099-12-31T18:30:00.000Z";
process.env.SESSION_RATE_LIMIT_MAX = "100000";
process.env.AUTH_RATE_LIMIT_MAX = "100000";
process.env.AUTH_IP_RATE_LIMIT_MAX = "100000";
process.env.SENSITIVE_RATE_LIMIT_MAX = "100000";

// ---- Drive client stub (counts calls, never networks)
const googleapis = require(path.join(serverDir, "node_modules", "googleapis"));
const driveCalls = [];
googleapis.google.drive = function () {
  return {
    files: {
      get: async function (params, opts) {
        driveCalls.push({
          method: "files.get",
          alt: params && params.alt ? params.alt : "metadata",
          range: !!(opts && opts.headers && opts.headers.Range),
        });
        return { data: {} };
      },
    },
  };
};

const app = require(path.join(serverDir, "src", "app"));
const db = require(path.join(serverDir, "src", "config", "db"));
const tokenService = require(path.join(serverDir, "src", "services", "tokenService"));

const queries = [];
let counting = false;
db.on("query", function (q) {
  if (counting) queries.push(q.sql);
});

const FIXED = new Date("2026-01-15T10:00:00Z");
const PAID_END = new Date("2099-12-31T18:30:00.000Z");

async function seed() {
  await db.raw(
    "TRUNCATE users, drive_nodes, saved_files, saved_notes, pdf_activity, semester_access, payment_requests, drive_thumbnails RESTART IDENTITY CASCADE"
  );
  const [unpaid] = await db("users").insert({ name: "Perf Unpaid", email: "perf-unpaid@example.test", role: "student", current_year: 1 }).returning("id");
  const [paid] = await db("users").insert({ name: "Perf Paid", email: "perf-paid@example.test", role: "student", current_year: 1 }).returning("id");
  const [admin] = await db("users").insert({ name: "Perf Admin", email: "perf-admin@example.test", role: "admin", current_year: 1 }).returning("id");
  await db("semester_access").insert({
    user_id: paid.id,
    starts_at: FIXED,
    ends_at: PAID_END,
    created_at: FIXED,
    updated_at: FIXED,
  });

  const folder = "application/vnd.google-apps.folder";
  const pdf = "application/pdf";
  const nodes = [];
  const add = (drive_id, parent, name, kind, path, position) =>
    nodes.push({
      drive_id,
      parent_drive_id: parent,
      name,
      mime_type: kind === "folder" ? folder : pdf,
      kind,
      depth: path.split("/").length - 1,
      path,
      created_time: FIXED,
      modified_time: FIXED,
      position,
    });
  add("d-y1", "root-folder", "Year 1", "folder", "Year 1", 0);
  add("d-phys", "d-y1", "Physics", "folder", "Year 1/Physics", 0);
  add("d-u1", "d-phys", "Unit 1", "folder", "Year 1/Physics/Unit 1", 0);
  add("d-u2", "d-phys", "Unit 2", "folder", "Year 1/Physics/Unit 2", 1);
  for (let i = 1; i <= 6; i++) add("d-phys-p" + i, "d-phys", "Physics note " + i + ".pdf", "file", "Year 1/Physics/Physics note " + i + ".pdf", 10 + i);
  for (let i = 1; i <= 12; i++) add("d-u1-p" + i, "d-u1", "Unit1 p" + i + ".pdf", "file", "Year 1/Physics/Unit 1/Unit1 p" + i + ".pdf", i);
  for (let i = 1; i <= 3; i++) add("d-u2-p" + i, "d-u2", "Unit2 p" + i + ".pdf", "file", "Year 1/Physics/Unit 2/Unit2 p" + i + ".pdf", i);
  for (let i = 1; i <= 3; i++) add("d-y1-s" + i, "d-y1", "Year 1 syllabus " + i + ".pdf", "file", "Year 1/Year 1 syllabus " + i + ".pdf", 20 + i);
  add("d-y3", "root-folder", "Year 3", "folder", "Year 3", 1);
  add("d-y3-notes", "d-y3", "Notes", "folder", "Year 3/Notes", 0);
  for (let i = 1; i <= 5; i++) add("d-y3-note-" + i, "d-y3-notes", "Open note " + i + ".pdf", "file", "Year 3/Notes/Open note " + i + ".pdf", i);
  await db("drive_nodes").insert(nodes);

  // Same saved list and opened-PDF history for every principal, so each
  // workflow does comparable work whichever entitlement branch applies.
  for (const uid of [unpaid.id, paid.id, admin.id]) {
    const saved = [];
    for (let i = 1; i <= 12; i++) saved.push({ user_id: uid, drive_id: "d-u1-p" + i, created_at: FIXED });
    for (let i = 1; i <= 3; i++) saved.push({ user_id: uid, drive_id: "d-y3-note-" + i, created_at: FIXED });
    await db("saved_files").insert(saved);
    await db("pdf_activity").insert([
      { user_id: uid, activity_type: "pdf_opened", resource_type: "drive", pdf_id: "d-u1-p1", pdf_name: "Unit1 p1.pdf", created_at: new Date("2026-01-16T10:00:00Z") },
      { user_id: uid, activity_type: "pdf_opened", resource_type: "drive", pdf_id: "d-u1-p2", pdf_name: "Unit1 p2.pdf", created_at: new Date("2026-01-17T10:00:00Z") },
    ]);
  }

  return { unpaid: unpaid.id, paid: paid.id, admin: admin.id };
}

const REQUESTS = [
  ["listRoot", "/api/drive"],
  ["listFolder y1 (1 folder, 3 files)", "/api/drive/nodes/d-y1"],
  ["listFolder phys (2 folders, 6 files)", "/api/drive/nodes/d-phys"],
  ["listFolder u1 (12 files, depth 3)", "/api/drive/nodes/d-u1"],
  ["getFile u1 p1 (depth 3)", "/api/drive/files/d-u1-p1"],
  ["getFile y3 note 1 (unprotected)", "/api/drive/files/d-y3-note-1"],
  ["thumbnail u1 p1 (cache miss)", "/api/drive/files/d-u1-p1/thumbnail"],
  ["saved list (12 files depth 3 + 3 files)", "/api/saved"],
  ["continue-studying (2 opened)", "/api/users/me/continue-studying"],
];

function sha(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex").slice(0, 16);
}

async function main() {
  const ids = await seed();
  const server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  const base = "http://127.0.0.1:" + server.address().port;
  const principals = [
    ["unpaid", ids.unpaid, 0],
    ["paid", ids.paid, 0],
    ["admin", ids.admin, 0],
  ];
  const results = [];
  for (const [who, userId] of principals) {
    const token = tokenService.signToken(userId, 0);
    for (const [label, url] of REQUESTS) {
      // Fresh thumbnail cache and fresh counters per request.
      await db("drive_thumbnails").del();
      driveCalls.length = 0;
      queries.length = 0;
      counting = true;
      const res = await fetch(base + url, { headers: { Cookie: "studykarle_token=" + token } });
      const buf = Buffer.from(await res.arrayBuffer());
      counting = false;
      results.push({
        principal: who,
        workflow: label,
        status: res.status,
        dbQueries: queries.length,
        driveCalls: driveCalls.length,
        driveCallKinds: driveCalls.map((c) => c.method + "(alt=" + c.alt + ",range=" + c.range + ")"),
        bodySha: sha(buf),
        bodyBytes: buf.length,
        sqlHead: who === "unpaid" ? queries.map((s) => s.replace(/\s+/g, " ").slice(0, 90)) : undefined,
      });
    }
  }
  server.close();
  fs.writeFileSync(outFile, JSON.stringify(results, null, 2));
  for (const r of results) {
    console.log([r.principal, r.workflow, r.status, "db=" + r.dbQueries, "drive=" + r.driveCalls, r.bodySha].join(" | "));
  }
  await db.destroy();
  process.exit(0);
}

main().catch(async function (err) {
  console.error("AUDIT FAILED", err);
  try {
    await db.destroy();
  } catch (e) {
    // ignore
  }
  process.exit(1);
});
