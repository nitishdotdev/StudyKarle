// HTTP-level tests for semester payment access.
// Stubs the database and Drive streaming; exercises real routes, CSRF, JWT.

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test_secret_change_me";
process.env.COOKIE_NAME = "studykarle_token";
process.env.GOOGLE_DRIVE_FOLDER_ID = "root-folder";
process.env.PAYMENT_UPI_ID = "studykarle@oksbi";
process.env.PAYMENT_PAYEE_NAME = "StudyKarle";
process.env.PAYMENT_ACCESS_ENDS_AT = "2099-12-31T18:30:00.000Z";
process.env.SESSION_RATE_LIMIT_MAX = "1000";
process.env.AUTH_RATE_LIMIT_MAX = "1000";
process.env.AUTH_IP_RATE_LIMIT_MAX = "1000";
process.env.SENSITIVE_RATE_LIMIT_MAX = "1000";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const http = require("http");
const { URL } = require("url");

function stubRel(rel, exports) {
  const full = require.resolve(path.join(__dirname, "..", "src", rel));
  require.cache[full] = { id: full, filename: full, loaded: true, exports };
}

const users = new Map();
let nextUserId = 1;
const driveNodes = new Map();
// Explicit fixture mapping; never derives production application UUIDs from
// storage IDs. Random IDs stay stable for this test process.
const fixtureIds = new Map();
function fixtureId(raw) {
  if (!fixtureIds.has(raw)) fixtureIds.set(raw, require("node:crypto").randomUUID());
  return fixtureIds.get(raw);
}
stubRel("models/driveResourceIdModel.js", {
  async publicIds(ids) { return new Map(ids.filter(id => id && (id === "root-folder" || driveNodes.has(id))).map(id => [id, fixtureId(id)])); },
  async storageIdFor(uuid) { return [...fixtureIds].find(([raw, id]) => id === uuid && (raw === "root-folder" || driveNodes.has(raw)))?.[0] || null; },
  async ensure(ids) { for (const id of ids) fixtureId(id); },
});

const uploadOperationId = require("node:crypto").randomUUID();
stubRel("models/adminUploadOperationModel.js", {
  async listUnresolved(limit) {
    assert.equal(limit, 50);
    return [{ id: uploadOperationId, state: "stored", updated_at: "2026-01-01T00:00:00.000Z",
      storage_id: "synthetic-private-upload", request_key: "private-fixture-key" }];
  },
});
const shares = new Map();
let nextShareId = 1;
const notes = new Map();
const paymentRequests = [];
let nextPaymentId = 1;
const entitlements = new Map();
let nextEntitlementId = 1;
const streamedFiles = [];
const savedFiles = new Map();

function resetState() {
  users.clear();
  nextUserId = 1;
  driveNodes.clear();
  shares.clear();
  nextShareId = 1;
  notes.clear();
  paymentRequests.length = 0;
  nextPaymentId = 1;
  entitlements.clear();
  nextEntitlementId = 1;
  streamedFiles.length = 0;
  savedFiles.clear();
  seedLibrary();
}

function seedLibrary() {
  driveNodes.set("year1", {
    drive_id: "year1",
    parent_drive_id: "root-folder",
    name: "Year 1",
    mime_type: "application/vnd.google-apps.folder",
    kind: "folder",
    depth: 1,
    path: "Year 1",
    size_bytes: null,
    modified_time: null,
  });
  driveNodes.set("year1-physics", {
    drive_id: "year1-physics",
    parent_drive_id: "year1",
    name: "Physics",
    mime_type: "application/vnd.google-apps.folder",
    kind: "folder",
    depth: 2,
    path: "Year 1/Physics",
    size_bytes: null,
    modified_time: null,
  });
  driveNodes.set("y1-pdf", {
    drive_id: "y1-pdf",
    parent_drive_id: "year1-physics",
    name: "kinematics.pdf",
    mime_type: "application/pdf",
    kind: "file",
    depth: 3,
    path: "Year 1/Physics/kinematics.pdf",
    size_bytes: 12000,
    modified_time: "2026-01-01T00:00:00.000Z",
  });
  driveNodes.set("year3", {
    drive_id: "year3",
    parent_drive_id: "root-folder",
    name: "Year 3",
    mime_type: "application/vnd.google-apps.folder",
    kind: "folder",
    depth: 1,
    path: "Year 3",
    size_bytes: null,
    modified_time: null,
  });
  driveNodes.set("y3-pdf", {
    drive_id: "y3-pdf",
    parent_drive_id: "year3",
    name: "networks.pdf",
    mime_type: "application/pdf",
    kind: "file",
    depth: 2,
    path: "Year 3/networks.pdf",
    size_bytes: 8000,
    modified_time: "2026-01-01T00:00:00.000Z",
  });
  driveNodes.set("misc-pdf", {
    drive_id: "misc-pdf",
    parent_drive_id: "root-folder",
    name: "Year 1 notes.pdf",
    mime_type: "application/pdf",
    kind: "file",
    depth: 1,
    path: "Year 1 notes.pdf",
    size_bytes: 4000,
    modified_time: "2026-01-01T00:00:00.000Z",
  });

  notes.set(11, {
    id: 11,
    title: "Year 1 Physics Notes",
    status: "published",
    drive_file_id: "note-y1",
    year_id: 1,
    year_label: "Year 1",
    subject_name: "Physics",
  });
  notes.set(33, {
    id: 33,
    title: "Year 3 COA Notes",
    status: "published",
    drive_file_id: "note-y3",
    year_id: 3,
    year_label: "Year 3",
    subject_name: "COA",
  });
  notes.set(44, {
    id: 44,
    title: "General Study Tips",
    status: "published",
    drive_file_id: "note-misc",
    year_id: null,
    year_label: null,
    subject_name: null,
  });
}

async function ancestorsOf(nodeId) {
  const ancestors = [];
  const seen = new Set();
  let current = driveNodes.get(nodeId);
  while (current && current.parent_drive_id && !seen.has(current.parent_drive_id)) {
    seen.add(current.parent_drive_id);
    const parent = driveNodes.get(current.parent_drive_id);
    if (!parent) break;
    ancestors.unshift({ name: parent.name, nodeId: parent.drive_id });
    current = parent;
  }
  return ancestors;
}

const userModel = {
  async create(data) {
    const row = {
      id: nextUserId++,
      name: data.name,
      email: String(data.email).toLowerCase(),
      password_hash: data.passwordHash || null,
      role: data.role || "student",
      token_version: 0,
    };
    users.set(row.id, row);
    return row;
  },
  async findById(id) {
    return users.get(id) || null;
  },
  publicUser(row) {
    if (!row) return null;
    return { id: row.id, name: row.name, email: row.email, role: row.role };
  },
};

const driveNodeModel = {
  async findById(id) {
    return driveNodes.get(id) || null;
  },
  async findFolderById(id) {
    const n = driveNodes.get(id);
    return n && n.kind === "folder" ? n : null;
  },
  async findFileById(id) {
    const n = driveNodes.get(id);
    return n && n.kind === "file" ? n : null;
  },
  async findByIds(ids) {
    return (ids || []).map((id) => driveNodes.get(id)).filter(Boolean);
  },
  async findChildren(parentId) {
    return Array.from(driveNodes.values()).filter(function (n) {
      return n.parent_drive_id === parentId;
    });
  },
  async findAncestors(id) {
    return ancestorsOf(id);
  },
  async findAncestorsForNodes(nodes) {
    return new Map(await Promise.all(nodes.map(async (node) => [node.nodeId, await ancestorsOf(node.nodeId)])));
  },
  async search(query) {
    const needle = String(query || "").toLowerCase();
    return Array.from(driveNodes.values()).filter(function (n) {
      return (
        String(n.name || "").toLowerCase().indexOf(needle) !== -1 ||
        String(n.path || "").toLowerCase().indexOf(needle) !== -1
      );
    });
  },
};

const driveShareModel = {
  async create(data) {
    const row = {
      id: nextShareId++,
      drive_id: data.driveId,
      token: data.token,
      permission: data.permission || "download",
      created_by: data.createdBy,
      expires_at: data.expiresAt || null,
      revoked_at: null,
      created_at: new Date(),
    };
    shares.set(row.token, row);
    shares.set("id:" + row.id, row);
    return row;
  },
  async findByToken(token) {
    return shares.get(token) || null;
  },
  async findManageableByDriveId() {
    return [];
  },
  async findManageableByDriveIdAndId(driveId, shareId, userId, isAdmin) {
    const row = shares.get("id:" + Number(shareId));
    if (!row || row.drive_id !== driveId) return null;
    if (!isAdmin && row.created_by !== userId) return null;
    return row;
  },
  async update(id, data) {
    const row = shares.get("id:" + Number(id));
    if (!row) return null;
    if (data.permission !== undefined) row.permission = data.permission;
    if (data.expiresAt !== undefined) row.expires_at = data.expiresAt;
    if (data.revokedAt !== undefined) row.revoked_at = data.revokedAt;
    return row;
  },
};

const noteModel = {
  async findById(id) {
    return notes.get(Number(id)) || null;
  },
  async findRawById(id) {
    return notes.get(Number(id)) || null;
  },
  async search() {
    return Array.from(notes.values());
  },
  async countSearch() {
    return notes.size;
  },
};

const paymentRequestModel = {
  async create(data) {
    const row = Object.assign(
      {
        id: nextPaymentId++,
        created_at: new Date(),
        reviewed_at: null,
        reviewed_by: null,
        currency: "INR",
        status: data.status || "pending",
      },
      data
    );
    paymentRequests.push(row);
    return row;
  },
  async findById(id) {
    return paymentRequests.find(function (r) {
      return r.id === Number(id);
    }) || null;
  },
  async findProofById(id) {
    return this.findById(id);
  },
  async findByReference(ref) {
    return paymentRequests.find(function (r) {
      return r.payment_reference === ref;
    }) || null;
  },
  async findLatestByUser(userId) {
    const rows = paymentRequests.filter(function (r) {
      return r.user_id === userId;
    });
    return rows.length ? rows[rows.length - 1] : null;
  },
  async findByUser(userId) {
    return paymentRequests.filter(function (r) {
      return r.user_id === userId;
    });
  },
  async list(filters) {
    let rows = paymentRequests.slice();
    if (filters && filters.status) {
      rows = rows.filter(function (r) {
        return r.status === filters.status;
      });
    }
    return rows.slice().reverse();
  },
  async update(id, patch) {
    const row = await this.findById(id);
    if (!row) return null;
    Object.assign(row, patch);
    return row;
  },
};

const semesterAccessModel = {
  async findByUserId(userId) {
    return entitlements.get(userId) || null;
  },
  async upsertForUser(userId, data) {
    const row = Object.assign(
      { id: nextEntitlementId++, user_id: userId, created_at: new Date() },
      entitlements.get(userId) || {},
      data
    );
    entitlements.set(userId, row);
    return row;
  },
};

// Knex transactions are callable (trx("table")) and expose trx.raw. The stub
// mirrors the subset the payment service uses so row locks and advisory locks
// are exercised through the same call shapes as production.
function createFakeTrx() {
  function trx(table) {
    const filters = {};
    const exclusions = {};
    const query = {
      where(conditions) {
        Object.assign(filters, conditions);
        return query;
      },
      whereNot(conditions) {
        Object.assign(exclusions, conditions);
        return query;
      },
      forUpdate() {
        return query;
      },
      async first() {
        if (table !== "payment_requests") return undefined;
        return paymentRequests.find(function (row) {
          // Route params arrive as strings; SQL compares them to integer ids.
          return Object.keys(exclusions).every(key => String(row[key]) !== String(exclusions[key])) && Object.keys(filters).every(function (key) {
            return String(row[key]) === String(filters[key]);
          });
        });
      },
    };
    return query;
  }
  trx.raw = async function () {
    return { rows: [] };
  };
  return trx;
}

stubRel("config/db.js", {
  async transaction(work) {
    const paySnap = paymentRequests.map(function (row) {
      return Object.assign({}, row);
    });
    const entSnap = new Map();
    entitlements.forEach(function (row, userId) {
      entSnap.set(userId, Object.assign({}, row));
    });
    try {
      return await work(createFakeTrx());
    } catch (err) {
      paymentRequests.length = 0;
      paySnap.forEach(function (row) {
        paymentRequests.push(row);
      });
      entitlements.clear();
      entSnap.forEach(function (row, userId) {
        entitlements.set(userId, row);
      });
      throw err;
    }
  },
});
stubRel("models/adminActivityModel.js", { async log() {} });
stubRel("models/userModel.js", userModel);
stubRel("models/driveNodeModel.js", driveNodeModel);
stubRel("models/driveShareModel.js", driveShareModel);
stubRel("models/noteModel.js", noteModel);
stubRel("models/paymentRequestModel.js", paymentRequestModel);
stubRel("models/semesterAccessModel.js", semesterAccessModel);
stubRel("models/driveThumbnailModel.js", {
  async findByDriveId() {
    return null;
  },
  async upsert() {
    return null;
  },
});
stubRel("models/savedFileModel.js", {
  async exists(userId, nodeId) {
    return savedFiles.get(userId + ":" + nodeId) === true;
  },
  async create(userId, nodeId) {
    savedFiles.set(userId + ":" + nodeId, true);
  },
  async remove(userId, nodeId) {
    savedFiles.delete(userId + ":" + nodeId);
  },
  async findByUser(userId) {
    const out = [];
    for (const [key, val] of savedFiles.entries()) {
      if (!val) continue;
      const sep = key.indexOf(":");
      if (Number(key.slice(0, sep)) !== userId) continue;
      const nodeId = key.slice(sep + 1);
      const node = driveNodes.get(nodeId);
      if (!node) continue;
      out.push({
        kind: node.kind,
        path: node.path,
        parent_drive_id: node.parent_drive_id,
        mime_type: node.mime_type,
        driveId: node.drive_id,
        name: node.name,
        size_bytes: node.size_bytes,
        modified_time: node.modified_time,
      });
    }
    return out;
  },
});
stubRel("models/savedNoteModel.js", {
  async findByUser() {
    return Array.from(notes.values());
  },
  async create() {},
  async remove() {},
});
stubRel("models/viewHistoryModel.js", {
  async record() {},
});
stubRel("models/driveShareModel.js", driveShareModel);
stubRel("services/driveService.js", {
  async streamFile(driveFileId, res) {
    streamedFiles.push(driveFileId);
    res.setHeader("Content-Type", "application/pdf");
    res.end("%PDF-fake-" + driveFileId);
  },
  async getThumbnail() {
    return { mimeType: "image/png", buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47]) };
  },
});
stubRel("services/pdfActivityService.js", {
  async recordOpen() {},
  async recordDownload() {},
  async recordShare() {},
  async recordLogin() {},
  async recent() {
    return [];
  },
});
stubRel("services/driveShareService.js", {
  async createShare(opts) {
    const crypto = require("crypto");
    const token = crypto.randomBytes(16).toString("hex");
    const row = await driveShareModel.create({
      driveId: opts.driveId,
      token: token,
      permission: opts.permission || "download",
      createdBy: opts.createdBy,
    });
    return {
      shareId: row.id,
      token: row.token,
      permission: row.permission,
      expiresAt: row.expires_at,
      createdAt: row.created_at,
    };
  },
  async resolveActiveToken(token) {
    const share = await driveShareModel.findByToken(token);
    if (!share || share.revoked_at) {
      const ApiError = require("../src/utils/ApiError");
      throw ApiError.notFound("Share link is invalid or has expired");
    }
    return share;
  },
});
function toPublicNode(node, parentDriveId) {
  return {
    nodeId: node.drive_id,
    parentNodeId: parentDriveId || null,
    name: node.name,
    kind: node.kind,
    mimeType: node.mime_type,
    sizeBytes: node.size_bytes ? Number(node.size_bytes) : null,
    createdTime: node.created_time ? new Date(node.created_time) : null,
    modifiedTime: node.modified_time ? new Date(node.modified_time) : null,
    depth: node.depth,
    path: node.path,
  };
}

function childrenOf(parentId) {
  const folders = [];
  const files = [];
  Array.from(driveNodes.values()).forEach(function (row) {
    if (row.parent_drive_id !== parentId) return;
    const pub = toPublicNode(row, parentId);
    if (row.kind === "folder") folders.push(pub);
    else files.push(pub);
  });
  return { folders: folders, files: files };
}

stubRel("services/driveNodeService.js", {
  async listRoot() {
    const rootId = "root-folder";
    const children = childrenOf(rootId);
    return {
      node: {
        nodeId: rootId,
        parentNodeId: null,
        name: "Library",
        kind: "folder",
        mimeType: "application/vnd.google-apps.folder",
        sizeBytes: null,
        createdTime: null,
        modifiedTime: null,
        depth: 0,
        path: "Library",
      },
      parent: null,
      ancestors: [],
      folders: children.folders,
      files: children.files,
    };
  },
  async listFolder(nodeId) {
    const node = driveNodes.get(nodeId);
    if (!node || node.kind !== "folder") {
      const ApiError = require("../src/utils/ApiError");
      throw ApiError.notFound("Folder not found");
    }
    const children = childrenOf(nodeId);
    const parent = node.parent_drive_id ? driveNodes.get(node.parent_drive_id) : null;
    return {
      node: toPublicNode(node, node.parent_drive_id),
      parent: parent ? toPublicNode(parent, parent.parent_drive_id) : null,
      ancestors: await ancestorsOf(nodeId),
      folders: children.folders,
      files: children.files,
    };
  },
  async getFile(nodeId) {
    const node = driveNodes.get(nodeId);
    if (!node || node.kind !== "file") {
      const ApiError = require("../src/utils/ApiError");
      throw ApiError.notFound("File not found");
    }
    const parent = node.parent_drive_id ? driveNodes.get(node.parent_drive_id) : null;
    return {
      node: toPublicNode(node, node.parent_drive_id),
      parent: parent ? toPublicNode(parent, parent.parent_drive_id) : null,
      ancestors: await ancestorsOf(nodeId),
    };
  },
});

const express = require("express");
const cookieParser = require("cookie-parser");
const csrf = require("../src/middleware/csrfProtection");
const errorHandler = require("../src/middleware/errorHandler");
const driveRoutes = require("../src/routes/driveRoutes");
const noteRoutes = require("../src/routes/noteRoutes");
const adminRoutes = require("../src/routes/adminRoutes");
const paymentRoutes = require("../src/routes/paymentRoutes");
const searchRoutes = require("../src/routes/searchRoutes");
const savedRoutes = require("../src/routes/savedRoutes");
const tokenService = require("../src/services/tokenService");

const app = express();
app.set("trust proxy", 1);
app.use(express.json());
app.use(cookieParser());
app.get("/api/csrf-token", csrf.issueToken);
app.use("/api", csrf);
app.use("/api", driveRoutes);
app.use("/api", noteRoutes);
app.use("/api", paymentRoutes);
app.use("/api/search", searchRoutes);
app.use("/api/saved", savedRoutes);
app.use("/api/admin", adminRoutes);
app.use(errorHandler);

let server;
let port;
test.before(function () {
  return new Promise(function (resolve) {
    server = app.listen(0, function () {
      port = server.address().port;
      resolve();
    });
  });
});
test.after(function () {
  return new Promise(function (resolve) {
    server.close(resolve);
  });
});
test.beforeEach(function () {
  resetState();
  process.env.PAYMENT_UPI_ID = "studykarle@oksbi";
  process.env.PAYMENT_PAYEE_NAME = "StudyKarle";
  process.env.PAYMENT_ACCESS_ENDS_AT = "2099-12-31T18:30:00.000Z";
});

let ipCounter = 0;
function newIp() {
  ipCounter += 1;
  return "198.51.100." + ipCounter;
}

function sendRequest(method, urlPath, opts) {
  opts = opts || {};
  return new Promise(function (resolve, reject) {
    const headers = Object.assign(
      {
        "x-forwarded-for": opts.ip || newIp(),
      },
      opts.headers || {}
    );
    if (opts.xrw !== false) headers["x-requested-with"] = "XMLHttpRequest";
    if (opts.json !== false && !headers["content-type"] && opts.body && !opts.rawBody) {
      headers["content-type"] = "application/json";
    }
    const cookies = [];
    if (opts.cookie) cookies.push(opts.cookie);
    if (opts.csrfCookie) cookies.push(opts.csrfCookie);
    if (cookies.length) headers.cookie = cookies.join("; ");
    if (opts.csrfToken) headers["x-csrf-token"] = opts.csrfToken;
    const r = http.request(
      { port: port, method: method, path: urlPath, headers: headers },
      function (res) {
        const chunks = [];
        res.on("data", function (c) {
          chunks.push(c);
        });
        res.on("end", function () {
          const buf = Buffer.concat(chunks);
          let json = null;
          try {
            json = JSON.parse(buf.toString("utf8"));
          } catch (e) {
            json = null;
          }
          resolve({
            status: res.statusCode,
            headers: res.headers,
            body: buf.toString("utf8"),
            buffer: buf,
            json: json,
          });
        });
      }
    );
    r.on("error", reject);
    if (opts.rawBody) r.write(opts.rawBody);
    else if (opts.body) r.write(JSON.stringify(opts.body));
    r.end();
  });
}

function fetchCsrf() {
  return sendRequest("GET", "/api/csrf-token", {}).then(function (res) {
    const cookies = (res.headers["set-cookie"] || [])
      .map(function (c) {
        return c.split(";")[0];
      })
      .join("; ");
    return {
      token: res.json && res.json.data ? res.json.data.csrfToken : null,
      cookie: cookies,
    };
  });
}

async function authCookieFor(user) {
  return "studykarle_token=" + tokenService.signToken(user.id, user.token_version || 0);
}

async function createStudent(name) {
  return userModel.create({
    name: name || "Student",
    email: (name || "student") + Date.now() + Math.random() + "@college.edu",
    role: "student",
  });
}

async function createAdmin() {
  return userModel.create({
    name: "Admin",
    email: "admin" + Date.now() + Math.random() + "@college.edu",
    role: "admin",
  });
}

async function mutating(user, method, urlPath, body) {
  const csrfTok = await fetchCsrf();
  const cookie = await authCookieFor(user);
  return sendRequest(method, urlPath, {
    cookie: cookie,
    csrfCookie: csrfTok.cookie,
    csrfToken: csrfTok.token,
    body: body,
  });
}

async function authedGet(user, urlPath) {
  const cookie = await authCookieFor(user);
  return sendRequest("GET", urlPath, { cookie: cookie });
}

test("unpaid student cannot preview a protected Drive file", async function () {
  const student = await createStudent("Unpaid");
  const res = await authedGet(student, ("/api/drive/files/" + fixtureId("y1-pdf") + "/preview"));
  assert.equal(res.status, 402);
  assert.equal(res.json.success, false);
  assert.equal(res.json.details.code, "PAYMENT_REQUIRED");
  assert.equal(streamedFiles.length, 0);
});

test("unpaid student cannot download a protected Drive file", async function () {
  const student = await createStudent("UnpaidDl");
  const res = await authedGet(student, ("/api/drive/files/" + fixtureId("y1-pdf") + "/download"));
  assert.equal(res.status, 402);
  assert.equal(streamedFiles.length, 0);
});

test("pending payment does not unlock protected preview", async function () {
  const student = await createStudent("Pending");
  await paymentRequestModel.create({
    user_id: student.id,
    payment_reference: "SK-PENDING1",
    amount_rupees: 9,
    status: "pending",
  });
  const res = await authedGet(student, ("/api/drive/files/" + fixtureId("y1-pdf") + "/preview"));
  assert.equal(res.status, 402);
  assert.equal(res.json.details.code, "PAYMENT_PENDING");
  assert.equal(streamedFiles.length, 0);
});

test("rejected payment does not unlock protected preview", async function () {
  const student = await createStudent("Rejected");
  await paymentRequestModel.create({
    user_id: student.id,
    payment_reference: "SK-REJECT1",
    amount_rupees: 9,
    status: "rejected",
  });
  const res = await authedGet(student, ("/api/drive/files/" + fixtureId("y1-pdf") + "/preview"));
  assert.equal(res.status, 402);
  assert.equal(res.json.details.code, "PAYMENT_REJECTED");
});

test("approved unexpired student can preview protected material", async function () {
  const student = await createStudent("Approved");
  const pay = await paymentRequestModel.create({
    user_id: student.id,
    payment_reference: "SK-OK1",
    amount_rupees: 9,
    status: "approved",
  });
  await semesterAccessModel.upsertForUser(student.id, {
    payment_request_id: pay.id,
    ends_at: new Date("2099-12-31T18:30:00.000Z"),
  });
  const res = await authedGet(student, ("/api/drive/files/" + fixtureId("y1-pdf") + "/preview"));
  assert.equal(res.status, 200);
  assert.match(res.body, /%PDF/);
  assert.equal(streamedFiles[0], "y1-pdf");
});

test("approved student still cannot download protected material", async function () {
  const student = await createStudent("ApprovedDl");
  const pay = await paymentRequestModel.create({
    user_id: student.id,
    payment_reference: "SK-OK2",
    amount_rupees: 9,
    status: "approved",
  });
  await semesterAccessModel.upsertForUser(student.id, {
    payment_request_id: pay.id,
    ends_at: new Date("2099-12-31T18:30:00.000Z"),
  });
  const res = await authedGet(student, ("/api/drive/files/" + fixtureId("y1-pdf") + "/download"));
  assert.equal(res.status, 403);
  assert.equal(streamedFiles.length, 0);
});

test("expired entitlement cannot preview protected material", async function () {
  const student = await createStudent("Expired");
  const pay = await paymentRequestModel.create({
    user_id: student.id,
    payment_reference: "SK-OLD",
    amount_rupees: 9,
    status: "approved",
  });
  await semesterAccessModel.upsertForUser(student.id, {
    payment_request_id: pay.id,
    ends_at: new Date("2020-01-01T00:00:00.000Z"),
  });
  const res = await authedGet(student, ("/api/drive/files/" + fixtureId("y1-pdf") + "/preview"));
  assert.equal(res.status, 402);
  assert.equal(res.json.details.code, "PAYMENT_EXPIRED");
  assert.equal(streamedFiles.length, 0);
});

test("admin can preview and download protected material without paying", async function () {
  const admin = await createAdmin();
  const preview = await authedGet(admin, ("/api/drive/files/" + fixtureId("y1-pdf") + "/preview"));
  assert.equal(preview.status, 200);
  const download = await authedGet(admin, ("/api/drive/files/" + fixtureId("y1-pdf") + "/download"));
  assert.equal(download.status, 200);
  assert.equal(streamedFiles.length, 2);
});

test("Year 3 files are paywalled: unpaid preview and download return 402", async function () {
  const student = await createStudent("Year3Unpaid");
  const preview = await authedGet(student, ("/api/drive/files/" + fixtureId("y3-pdf") + "/preview"));
  assert.equal(preview.status, 402);
  assert.equal(preview.json.details.code, "PAYMENT_REQUIRED");
  const download = await authedGet(student, ("/api/drive/files/" + fixtureId("y3-pdf") + "/download"));
  assert.equal(download.status, 402);
  assert.equal(streamedFiles.length, 0);
});

test("files outside any year folder remain previewable without payment", async function () {
  const student = await createStudent("FreeFile");
  const preview = await authedGet(student, ("/api/drive/files/" + fixtureId("misc-pdf") + "/preview"));
  assert.equal(preview.status, 200);
  const download = await authedGet(student, ("/api/drive/files/" + fixtureId("misc-pdf") + "/download"));
  assert.equal(download.status, 403);
  assert.equal(streamedFiles.length, 1);
  assert.equal(streamedFiles[0], "misc-pdf");
});

test("unpaid student cannot download a Year 3 file", async function () {
  const student = await createStudent("Year3Dl");
  const res = await authedGet(student, ("/api/drive/files/" + fixtureId("y3-pdf") + "/download"));
  assert.equal(res.status, 402);
  assert.equal(streamedFiles.length, 0);
});

test("pending student cannot download Year 3 material", async function () {
  const student = await createStudent("PendingDl");
  await paymentRequestModel.create({
    user_id: student.id,
    payment_reference: "SK-PENDDL",
    amount_rupees: 9,
    status: "pending",
  });
  const res = await authedGet(student, ("/api/drive/files/" + fixtureId("y3-pdf") + "/download"));
  assert.equal(res.status, 402);
  assert.equal(res.json.details.code, "PAYMENT_PENDING");
  assert.equal(streamedFiles.length, 0);
});

test("rejected student cannot download Year 3 material", async function () {
  const student = await createStudent("RejectDl");
  await paymentRequestModel.create({
    user_id: student.id,
    payment_reference: "SK-REJDL",
    amount_rupees: 9,
    status: "rejected",
  });
  const res = await authedGet(student, ("/api/drive/files/" + fixtureId("y3-pdf") + "/download"));
  assert.equal(res.status, 402);
  assert.equal(res.json.details.code, "PAYMENT_REJECTED");
  assert.equal(streamedFiles.length, 0);
});

test("expired student cannot download Year 3 material", async function () {
  const student = await createStudent("ExpiredDl");
  const pay = await paymentRequestModel.create({
    user_id: student.id,
    payment_reference: "SK-OLDDL",
    amount_rupees: 9,
    status: "approved",
  });
  await semesterAccessModel.upsertForUser(student.id, {
    payment_request_id: pay.id,
    ends_at: new Date("2020-01-01T00:00:00.000Z"),
  });
  const res = await authedGet(student, ("/api/drive/files/" + fixtureId("y3-pdf") + "/download"));
  assert.equal(res.status, 402);
  assert.equal(res.json.details.code, "PAYMENT_EXPIRED");
  assert.equal(streamedFiles.length, 0);
});

test("approved student can preview Year 3 material but not download it", async function () {
  const student = await createStudent("ApprovedY3");
  const pay = await paymentRequestModel.create({
    user_id: student.id,
    payment_reference: "SK-OKY3",
    amount_rupees: 9,
    status: "approved",
  });
  await semesterAccessModel.upsertForUser(student.id, {
    payment_request_id: pay.id,
    ends_at: new Date("2099-12-31T18:30:00.000Z"),
  });
  const preview = await authedGet(student, ("/api/drive/files/" + fixtureId("y3-pdf") + "/preview"));
  assert.equal(preview.status, 200);
  assert.equal(streamedFiles[0], "y3-pdf");
  const download = await authedGet(student, ("/api/drive/files/" + fixtureId("y3-pdf") + "/download"));
  assert.equal(download.status, 403);
  assert.equal(streamedFiles.length, 1);
});

test("admin can download unprotected material", async function () {
  const admin = await createAdmin();
  const res = await authedGet(admin, ("/api/drive/files/" + fixtureId("y3-pdf") + "/download"));
  assert.equal(res.status, 200);
  assert.equal(streamedFiles[0], "y3-pdf");
});

test("students cannot download paywalled notes", async function () {
  const student = await createStudent("NoteDl");
  const protectedDl = await authedGet(student, "/api/notes/11/download");
  assert.equal(protectedDl.status, 402);
  const year3Dl = await authedGet(student, "/api/notes/33/download");
  assert.equal(year3Dl.status, 402);
  const unannotatedDl = await authedGet(student, "/api/notes/44/download");
  assert.equal(unannotatedDl.status, 403);
  assert.equal(streamedFiles.length, 0);
});

test("admin can download unprotected notes", async function () {
  const admin = await createAdmin();
  const res = await authedGet(admin, "/api/notes/33/download");
  assert.equal(res.status, 200);
  assert.equal(streamedFiles[0], "note-y3");
});

test("unpaid student cannot preview a protected legacy note", async function () {
  const student = await createStudent("NoteUnpaid");
  const res = await authedGet(student, "/api/notes/11/preview");
  assert.equal(res.status, 402);
  assert.equal(streamedFiles.length, 0);
});

test("unpaid student can still preview an unannotated note", async function () {
  const student = await createStudent("NoteFree");
  const res = await authedGet(student, "/api/notes/44/preview");
  assert.equal(res.status, 200);
});

test("unpaid student cannot preview a Year 3 note", async function () {
  const student = await createStudent("NoteY3Unpaid");
  const res = await authedGet(student, "/api/notes/33/preview");
  assert.equal(res.status, 402);
  assert.equal(streamedFiles.length, 0);
});

test("share URLs cannot bypass the protected-material paywall", async function () {
  const admin = await createAdmin();
  const created = await mutating(admin, "POST", ("/api/drive/files/" + fixtureId("y1-pdf") + "/share"), {
    permission: "preview",
  });
  // Admin may be forbidden from creating a public bypass, or the token
  // itself must not stream the file. Either outcome is acceptable as long
  // as the PDF is never returned without entitlement.
  if (created.status === 201) {
    const token = created.json.data.token;
    const preview = await sendRequest("GET", "/api/drive/shares/" + token + "/preview", {});
    assert.notEqual(preview.status, 200);
    assert.equal(streamedFiles.indexOf("y1-pdf"), -1);
    const download = await sendRequest("GET", "/api/drive/shares/" + token + "/download", {});
    assert.notEqual(download.status, 200);
  } else {
    assert.ok(created.status === 403 || created.status === 402);
  }
});

test("students cannot create share links for protected files", async function () {
  const student = await createStudent("Sharer");
  const pay = await paymentRequestModel.create({
    user_id: student.id,
    payment_reference: "SK-SHARE",
    amount_rupees: 9,
    status: "approved",
  });
  await semesterAccessModel.upsertForUser(student.id, {
    payment_request_id: pay.id,
    ends_at: new Date("2099-12-31T18:30:00.000Z"),
  });
  const res = await mutating(student, "POST", ("/api/drive/files/" + fixtureId("y1-pdf") + "/share"), {
    permission: "preview",
  });
  assert.ok(res.status === 403 || res.status === 402);
});

test("checkout fails closed when UPI configuration is missing", async function () {
  process.env.PAYMENT_UPI_ID = "";
  const student = await createStudent("NoUpi");
  const res = await mutating(student, "POST", "/api/payments/checkout", {});
  assert.equal(res.status, 503);
  assert.equal(entitlements.size, 0);
});

test("checkout fails closed when semester end date is invalid", async function () {
  process.env.PAYMENT_ACCESS_ENDS_AT = "bogus";
  const student = await createStudent("BadDate");
  const res = await mutating(student, "POST", "/api/payments/checkout", {});
  assert.equal(res.status, 503);
});

test("checkout returns a unique reference, ₹9 amount, and server UPI details", async function () {
  const student = await createStudent("Checkout");
  const res = await mutating(student, "POST", "/api/payments/checkout", {
    amount: 1,
    accessEndsAt: "2099-01-01",
  });
  assert.equal(res.status, 201);
  const data = res.json.data;
  assert.equal(data.amountRupees, 9);
  assert.equal(data.upiId, "studykarle@oksbi");
  assert.equal(data.persisted, true);
  assert.ok(data.paymentReference);
  assert.ok(data.upiUri.indexOf("am=9.00") !== -1);
  assert.ok(data.upiUri.indexOf(data.paymentReference) !== -1);
  assert.ok(data.upiUri.indexOf("studykarle@oksbi") !== -1);
});

test("checkout ignores legacy course attribution and never stores a source course", async function () {
  const student = await createStudent("NoAttribution");
  const res = await mutating(student, "POST", "/api/payments/checkout", {
    sourceCourseSlug: "any-course",
  });
  assert.equal(res.status, 201);
  assert.equal(paymentRequests[0].source_course_slug, undefined);
});

test("preview checkout does not save a payment request", async function () {
  const student = await createStudent("Preview");
  const res = await authedGet(student, "/api/payments/checkout");
  assert.equal(res.status, 200);
  const data = res.json.data;
  assert.equal(data.persisted, false);
  assert.equal(data.amountRupees, 9);
  assert.ok(data.paymentReference);
  assert.ok(data.upiUri.indexOf(data.paymentReference) !== -1);
  assert.equal(paymentRequests.length, 0);
});

test("complete setup persists the previewed payment reference", async function () {
  const student = await createStudent("Complete");
  const preview = await authedGet(student, "/api/payments/checkout");
  assert.equal(preview.status, 200);
  assert.equal(paymentRequests.length, 0);
  const ref = preview.json.data.paymentReference;
  const saved = await mutating(student, "POST", "/api/payments/checkout", {
    paymentReference: ref,
  });
  assert.equal(saved.status, 201);
  assert.equal(saved.json.data.persisted, true);
  assert.equal(saved.json.data.paymentReference, ref);
  assert.equal(paymentRequests.length, 1);
  assert.equal(paymentRequests[0].payment_reference, ref);
});

test("students can only read their own payment records", async function () {
  const a = await createStudent("Alice");
  const b = await createStudent("Bob");
  await paymentRequestModel.create({
    user_id: a.id,
    payment_reference: "SK-ALICE",
    amount_rupees: 9,
    status: "pending",
  });
  const own = await authedGet(a, "/api/payments/me");
  assert.equal(own.status, 200);
  assert.equal(own.json.data.payments.length, 1);
  assert.equal(own.json.data.payments[0].paymentReference, "SK-ALICE");

  const other = await authedGet(b, "/api/payments/" + (paymentRequests[0].id));
  assert.ok(other.status === 403 || other.status === 404);

  const spoof = await authedGet(b, "/api/payments/me?userId=" + a.id);
  assert.equal(spoof.status, 200);
  assert.equal(spoof.json.data.payments.length, 0);
});

test("students cannot approve payments", async function () {
  const student = await createStudent("Sneaky");
  const pay = await paymentRequestModel.create({
    user_id: student.id,
    payment_reference: "SK-SNEAK",
    amount_rupees: 9,
    status: "pending",
  });
  const res = await mutating(student, "POST", "/api/admin/payments/" + pay.id + "/approve", {
    status: "approved",
    endsAt: "2099-12-31",
  });
  assert.equal(res.status, 403);
  const row = await paymentRequestModel.findById(pay.id);
  assert.equal(row.status, "pending");
});

test("admin can list pending payments and approve using server expiry", async function () {
  const student = await createStudent("Waiter");
  const admin = await createAdmin();
  const pay = await paymentRequestModel.create({
    user_id: student.id,
    payment_reference: "SK-WAIT",
    amount_rupees: 9,
    status: "pending",
    proof_bytes: Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
    proof_mime_type: "image/jpeg",
    proof_size_bytes: 4,
    submitted_at: new Date(),
  });
  const list = await authedGet(admin, "/api/admin/payments?status=pending");
  assert.equal(list.status, 200);
  assert.equal(list.json.data.payments.length, 1);
  assert.equal(list.headers["cache-control"], "private, no-store");
  assert.equal(Object.hasOwn(list.json.data.payments[0], "requestedDriveId"), false);
  const detail = await authedGet(admin, "/api/admin/payments/" + pay.id);
  assert.equal(detail.status, 200);
  assert.equal(detail.headers["cache-control"], "private, no-store");
  assert.equal(Object.hasOwn(detail.json.data, "requestedDriveId"), false);
  const mine = await authedGet(student, "/api/payments/" + pay.id);
  assert.equal(mine.status, 200);
  assert.equal(mine.headers["cache-control"], "private, no-store");

  const approve = await mutating(admin, "POST", "/api/admin/payments/" + pay.id + "/approve", {
    bankCreditConfirmed: true,
    endsAt: "2001-01-01T00:00:00.000Z",
  });
  assert.equal(approve.status, 200);
  const row = await paymentRequestModel.findById(pay.id);
  assert.equal(row.status, "approved");
  assert.equal(row.reviewed_by, admin.id);
  const ent = await semesterAccessModel.findByUserId(student.id);
  assert.ok(ent);
  assert.equal(new Date(ent.ends_at).getUTCFullYear(), 2099);

  const shot = await authedGet(admin, "/api/admin/payments/" + pay.id + "/screenshot");
  assert.equal(shot.status, 200);
  assert.match(String(shot.headers["content-type"]), /image/);
  assert.equal(shot.headers["cache-control"], "private, no-store");
  assert.equal(shot.headers["content-disposition"], 'inline; filename="payment-proof.jpg"');
  assert.equal(shot.headers["x-content-type-options"], "nosniff");
  assert.deepEqual(shot.buffer, Buffer.from([0xff, 0xd8, 0xff, 0xe0]));
});

test("students cannot fetch another student's payment screenshot", async function () {
  const student = await createStudent("Nosy");
  const other = await createStudent("Owner");
  const pay = await paymentRequestModel.create({
    user_id: other.id,
    payment_reference: "SK-SHOT",
    amount_rupees: 9,
    status: "pending",
    proof_bytes: Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
    proof_mime_type: "image/jpeg",
  });
  const res = await authedGet(student, "/api/admin/payments/" + pay.id + "/screenshot");
  assert.equal(res.status, 403);
});

test("repeated checkout while pending reuses the same payment reference", async function () {
  const student = await createStudent("Repeat");
  const first = await mutating(student, "POST", "/api/payments/checkout", {});
  const second = await mutating(student, "POST", "/api/payments/checkout", {});
  assert.equal(first.status, 201);
  assert.equal(second.status, 200);
  assert.equal(first.json.data.paymentReference, second.json.data.paymentReference);
  const pending = paymentRequests.filter(function (r) {
    return r.user_id === student.id && r.status === "pending";
  });
  assert.equal(pending.length, 1);
});

test("preview checkout reuses a pending payment without creating another", async function () {
  const student = await createStudent("PreviewPending");
  const first = await mutating(student, "POST", "/api/payments/checkout", {});
  const preview = await authedGet(student, "/api/payments/checkout");
  assert.equal(preview.status, 200);
  assert.equal(preview.json.data.persisted, true);
  assert.equal(preview.json.data.paymentReference, first.json.data.paymentReference);
  assert.equal(paymentRequests.length, 1);
});

test("thumbnail endpoint returns an image, not the original PDF", async function () {
  const student = await createStudent("Thumbs");
  const res = await authedGet(student, ("/api/drive/files/" + fixtureId("y1-pdf") + "/thumbnail"));
  assert.equal(res.status, 200);
  assert.match(String(res.headers["content-type"]), /image/);
  assert.equal(res.body.indexOf("%PDF"), -1);
});

test("Drive listing marks Year 1 files as locked for unpaid students", async function () {
  const student = await createStudent("Catalog");
  const y1Res = await authedGet(student, ("/api/drive/nodes/" + fixtureId("year1-physics")));
  assert.equal(y1Res.status, 200);
  const y1 = (y1Res.json.data.files || []).find(function (f) {
    return f.nodeId === fixtureId("y1-pdf");
  });
  assert.equal(y1 && y1.protected, true);
  assert.equal(y1 && y1.canPreview, false);
  assert.equal(y1 && y1.canDownload, false);

  const y3Res = await authedGet(student, ("/api/drive/nodes/" + fixtureId("year3")));
  assert.equal(y3Res.status, 200);
  const y3 = (y3Res.json.data.files || []).find(function (f) {
    return f.nodeId === fixtureId("y3-pdf");
  });
  assert.equal(y3 && y3.protected, true);
  assert.equal(y3 && y3.canPreview, false);
  assert.equal(y3 && y3.canDownload, false);

  const root = await authedGet(student, "/api/drive");
  assert.equal(root.status, 200);
  const misc = (root.json.data.files || []).find(function (f) {
    return f.nodeId === fixtureId("misc-pdf");
  });
  assert.equal(misc && misc.protected, false);
  assert.equal(misc && misc.canPreview, true);
  assert.equal(misc && misc.canDownload, false);
});

test("search results include access flags for unpaid students", async function () {
  const student = await createStudent("SearchPay");
  const res = await authedGet(student, "/api/search?q=Year");
  assert.equal(res.status, 200);
  const rows = res.json.data || [];
  const y1 = rows.find(function (n) {
    return n.id === 11;
  });
  const y3 = rows.find(function (n) {
    return n.id === 33;
  });
  assert.equal(y1 && y1.protected, true);
  assert.equal(y1 && y1.canPreview, false);
  assert.equal(y1 && y1.canDownload, false);
  assert.equal(y3 && y3.protected, true);
  assert.equal(y3 && y3.canPreview, false);
  assert.equal(y3 && y3.canDownload, false);
});

test("saved listings include access flags for unpaid students", async function () {
  const student = await createStudent("SavedPay");
  savedFiles.set(student.id + ":y1-pdf", true);
  savedFiles.set(student.id + ":y3-pdf", true);
  const res = await authedGet(student, "/api/saved");
  assert.equal(res.status, 200);
  const notesRows = (res.json.data && res.json.data.notes) || [];
  const filesRows = (res.json.data && res.json.data.files) || [];
  const y1Note = notesRows.find(function (n) {
    return n.id === 11;
  });
  const y1File = filesRows.find(function (f) {
    return f.driveId === fixtureId("y1-pdf");
  });
  const y3File = filesRows.find(function (f) {
    return f.driveId === fixtureId("y3-pdf");
  });
  assert.equal(y1Note && y1Note.protected, true);
  assert.equal(y1Note && y1Note.canPreview, false);
  assert.equal(y1Note && y1Note.canDownload, false);
  assert.equal(y1File && y1File.protected, true);
  assert.equal(y1File && y1File.canPreview, false);
  assert.equal(y1File && y1File.canDownload, false);
  assert.equal(y3File && y3File.protected, true);
  assert.equal(y3File && y3File.canPreview, false);
  assert.equal(y3File && y3File.canDownload, false);
});

test("admins cannot start student checkout", async function () {
  const admin = await createAdmin();
  const res = await mutating(admin, "POST", "/api/payments/checkout", {});
  assert.equal(res.status, 403);
  assert.equal(paymentRequests.length, 0);
});

test("admins cannot submit payment proof", async function () {
  const admin = await createAdmin();
  const res = await mutating(admin, "POST", "/api/payments/submit", { utr: "ABC123" });
  assert.equal(res.status, 403);
});

test("admin cannot approve a pending payment that has no screenshot", async function () {
  const student = await createStudent("NoProof");
  const admin = await createAdmin();
  const pay = await paymentRequestModel.create({
    user_id: student.id,
    payment_reference: "SK-NOPROOF",
    amount_rupees: 9,
    status: "pending",
  });
  const approve = await mutating(admin, "POST", "/api/admin/payments/" + pay.id + "/approve", { bankCreditConfirmed: true });
  assert.equal(approve.status, 400);
  const row = await paymentRequestModel.findById(pay.id);
  assert.equal(row.status, "pending");
  assert.equal(await semesterAccessModel.findByUserId(student.id), null);
});

test("repeat approval of an already approved payment is safe", async function () {
  const student = await createStudent("RepeatOk");
  const admin = await createAdmin();
  const pay = await paymentRequestModel.create({
    user_id: student.id,
    payment_reference: "SK-REPEATOK",
    amount_rupees: 9,
    status: "pending",
    proof_bytes: Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
    proof_mime_type: "image/jpeg",
    proof_size_bytes: 4,
    submitted_at: new Date(),
  });
  const first = await mutating(admin, "POST", "/api/admin/payments/" + pay.id + "/approve", { bankCreditConfirmed: true });
  assert.equal(first.status, 200);
  const ent = await semesterAccessModel.findByUserId(student.id);
  assert.ok(ent);
  const endsAt = ent.ends_at;
  const second = await mutating(admin, "POST", "/api/admin/payments/" + pay.id + "/approve", {});
  assert.equal(second.status, 200);
  const row = await paymentRequestModel.findById(pay.id);
  assert.equal(row.status, "approved");
  const again = await semesterAccessModel.findByUserId(student.id);
  assert.equal(again.id, ent.id);
  assert.equal(String(again.ends_at), String(endsAt));
  assert.equal(again.payment_request_id, pay.id);
});

test("approval does not persist when entitlement write fails", async function () {
  const student = await createStudent("TxnFail");
  const admin = await createAdmin();
  const pay = await paymentRequestModel.create({
    user_id: student.id,
    payment_reference: "SK-TXNFAIL",
    amount_rupees: 9,
    status: "pending",
    proof_bytes: Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
    proof_mime_type: "image/jpeg",
    proof_size_bytes: 4,
    submitted_at: new Date(),
  });
  const originalUpsert = semesterAccessModel.upsertForUser;
  semesterAccessModel.upsertForUser = async function () {
    throw new Error("entitlement write failed");
  };
  try {
    const approve = await mutating(admin, "POST", "/api/admin/payments/" + pay.id + "/approve", { bankCreditConfirmed: true });
    assert.ok(approve.status >= 500);
    const row = await paymentRequestModel.findById(pay.id);
    assert.equal(row.status, "pending");
    assert.equal(row.reviewed_by, null);
    assert.equal(await semesterAccessModel.findByUserId(student.id), null);
  } finally {
    semesterAccessModel.upsertForUser = originalUpsert;
  }
});

test("students cannot create downloadable share links that bypass the download ban", async function () {
  const student = await createStudent("ShareBypass");
  const created = await mutating(student, "POST", ("/api/drive/files/" + fixtureId("y3-pdf") + "/share"), {
    permission: "download",
  });
  if (created.status === 201) {
    const token = created.json.data.token;
    const download = await sendRequest("GET", "/api/drive/shares/" + token + "/download", {});
    assert.notEqual(download.status, 200);
    assert.equal(streamedFiles.length, 0);
  } else {
    assert.ok(created.status === 403 || created.status === 402);
  }
});

test("students cannot promote a preview share to download", async function () {
  const student = await createStudent("SharePromote");
  const created = await mutating(student, "POST", ("/api/drive/files/" + fixtureId("misc-pdf") + "/share"), {
    permission: "preview",
  });
  assert.equal(created.status, 201);
  const shareId = created.json.data.shareId;
  const token = created.json.data.token;
  const updated = await mutating(
    student,
    "PATCH",
    ("/api/drive/files/" + fixtureId("misc-pdf") + "/share/") + shareId,
    { permission: "download" }
  );
  assert.equal(updated.status, 403);
  const row = await driveShareModel.findByToken(token);
  assert.equal(row.permission, "preview");
});

test("existing download-labelled share tokens remain view-only", async function () {
  const admin = await createAdmin();
  const legacy = await driveShareModel.create({ driveId: "misc-pdf", token: "legacy-fixture-view-token",
    permission: "download", createdBy: admin.id });
  const token = legacy.token;
  const metadata = await sendRequest("GET", "/api/drive/shares/" + token, {});
  assert.equal(metadata.status, 200);
  assert.equal(metadata.json.data.permission, "preview");
  const download = await sendRequest("GET", "/api/drive/shares/" + token + "/download", {});
  assert.notEqual(download.status, 200);
  assert.equal(streamedFiles.length, 0);
  const student = await createStudent("ShareViewer");
  const asStudent = await authedGet(student, "/api/drive/shares/" + token + "/download");
  assert.notEqual(asStudent.status, 200);
  assert.equal(streamedFiles.length, 0);
  const preview = await sendRequest("GET", "/api/drive/shares/" + token + "/preview", {});
  assert.equal(preview.status, 200);
  assert.deepEqual(streamedFiles, ["misc-pdf"]);
  assert.equal((await driveShareModel.findByToken(token)).permission, "download");
});

test("student reference share defaults to view-only without a permission field", async function () {
  const student = await createStudent("ShareDefault");
  const created = await mutating(student, "POST", ("/api/drive/files/" + fixtureId("misc-pdf") + "/share"), {});
  assert.equal(created.status, 201);
  assert.equal(created.json.data.permission, "preview");
  const row = await driveShareModel.findByToken(created.json.data.token);
  assert.equal(row.permission, "preview");
});

test("admin direct downloads continue while new shares default to view-only", async function () {
  const admin = await createAdmin();
  const denied = await mutating(admin, "POST", ("/api/drive/files/" + fixtureId("misc-pdf") + "/share"), { permission: "download" });
  assert.equal(denied.status, 403);
  const created = await mutating(admin, "POST", ("/api/drive/files/" + fixtureId("misc-pdf") + "/share"), {});
  assert.equal(created.status, 201);
  assert.equal(created.json.data.permission, "preview");
  const token = created.json.data.token;
  assert.equal((await mutating(admin, "PATCH", ("/api/drive/files/" + fixtureId("misc-pdf") + "/share/") + created.json.data.shareId, {
    permission: "download"
  })).status, 403);
  const publicDl = await sendRequest("GET", "/api/drive/shares/" + token + "/download", {});
  assert.notEqual(publicDl.status, 200);
  const direct = await authedGet(admin, ("/api/drive/files/" + fixtureId("misc-pdf") + "/download"));
  assert.equal(direct.status, 200);
  assert.equal(streamedFiles[0], "misc-pdf");
});

test("authorized private previews return stable opaque validators for conditional requests", async function () {
  const admin = await createAdmin();
  for (const path of [("/api/drive/files/" + fixtureId("misc-pdf") + "/preview"), "/api/notes/44/preview"]) {
    const first = await authedGet(admin, path);
    assert.equal(first.status, 200);
    assert.match(first.headers.etag, /^"r1-[a-f0-9]{64}"$/);
    assert.equal(first.headers["cache-control"], "private, no-store");
    const priorStreams = streamedFiles.length;
    const repeat = await sendRequest("GET", path, { cookie: await authCookieFor(admin), headers: {
      "if-none-match": first.headers.etag,
    } });
    assert.equal(repeat.status, 304);
    assert.equal(repeat.headers["cache-control"], "private, no-store");
    assert.equal(streamedFiles.length, priorStreams);
  }
});

test("protected preview conditional requests recheck active entitlement", async function () {
  const student = await createStudent("ConditionalAccess");
  const other = await createStudent("ConditionalOther");
  const pay = await paymentRequestModel.create({
    user_id: student.id, payment_reference: "SK-CONDITIONAL", amount_rupees: 9, status: "approved",
  });
  await semesterAccessModel.upsertForUser(student.id, {
    payment_request_id: pay.id,
    ends_at: new Date("2099-12-31T18:30:00.000Z"),
  });
  const credentials = await authCookieFor(student);
  const otherCredentials = await authCookieFor(other);
  const previews = [];
  for (const path of [("/api/drive/files/" + fixtureId("y1-pdf") + "/preview"), "/api/notes/11/preview"]) {
    const initial = await authedGet(student, path);
    assert.equal(initial.status, 200);
    assert.equal(initial.headers["cache-control"], "private, no-store");
    const headers = { "if-none-match": initial.headers.etag };
    assert.equal((await sendRequest("GET", path, { cookie: credentials, headers })).status, 304);
    previews.push({ path, headers });
  }
  const priorStreams = streamedFiles.length;
  await semesterAccessModel.upsertForUser(student.id, { revoked_at: new Date() });
  for (const { path, headers } of previews) {
    assert.equal((await sendRequest("GET", path, { cookie: credentials, headers })).status, 402);
    assert.equal((await sendRequest("GET", path, { cookie: otherCredentials, headers })).status, 402);
    assert.equal((await sendRequest("GET", path, { headers })).status, 401);
  }
  assert.equal(streamedFiles.length, priorStreams);
});

test("drive and saved resources use mapped application identities", async function () {
  const admin = await createAdmin();
  const response = await authedGet(admin, "/api/drive/files/" + fixtureId("y1-pdf"));
  assert.equal(response.status, 200);
  assert.equal(response.json.data.node.nodeId, fixtureId("y1-pdf"));
  assert.ok(!JSON.stringify(response.json.data).includes('"y1-pdf"'));
  assert.equal((await authedGet(admin, "/api/drive/files/y1-pdf")).status, 404);
});

test("administrator unresolved upload summaries omit storage identifiers", async function () {
  const admin = await createAdmin();
  const student = await createStudent("UploadStatus");
  const path = "/api/admin/notes/upload-operations";
  const result = await authedGet(admin, path);
  assert.equal(result.status, 200);
  assert.equal(result.headers["cache-control"], "private, no-store");
  assert.deepEqual(result.json.data.operations, [{ id: uploadOperationId, state: "stored", updated_at: "2026-01-01T00:00:00.000Z" }]);
  assert.equal((await authedGet(student, path)).status, 403);
});

test("Year 3 files cannot be shared publicly, even by admins", async function () {
  const admin = await createAdmin();
  const created = await mutating(admin, "POST", ("/api/drive/files/" + fixtureId("y3-pdf") + "/share"), {
    permission: "preview",
  });
  assert.equal(created.status, 403);
  assert.equal(streamedFiles.length, 0);
});

test("rejecting an approved payment does not leave an active entitlement", async function () {
  const student = await createStudent("RevokeAccess");
  const admin = await createAdmin();
  const pay = await paymentRequestModel.create({
    user_id: student.id,
    payment_reference: "SK-REVOKE",
    amount_rupees: 9,
    status: "pending",
    proof_bytes: Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
    proof_mime_type: "image/jpeg",
    proof_size_bytes: 4,
    submitted_at: new Date(),
  });
  const approve = await mutating(admin, "POST", "/api/admin/payments/" + pay.id + "/approve", { bankCreditConfirmed: true });
  assert.equal(approve.status, 200);
  assert.ok(await semesterAccessModel.findByUserId(student.id));
  const reject = await mutating(admin, "POST", "/api/admin/payments/" + pay.id + "/reject", {
    note: "mistake",
  });
  assert.ok(reject.status === 400 || reject.status === 409);
  const row = await paymentRequestModel.findById(pay.id);
  assert.equal(row.status, "approved");
  const ent = await semesterAccessModel.findByUserId(student.id);
  assert.ok(ent);
  const access = await authedGet(student, "/api/payments/access");
  assert.equal(access.json.data.hasAccess, true);
});

test("access status for an approved student reports active entitlement", async function () {
  const student = await createStudent("Active");
  const pay = await paymentRequestModel.create({
    user_id: student.id,
    payment_reference: "SK-ACT",
    amount_rupees: 9,
    status: "approved",
  });
  await semesterAccessModel.upsertForUser(student.id, {
    payment_request_id: pay.id,
    ends_at: new Date("2099-12-31T18:30:00.000Z"),
  });
  const res = await authedGet(student, "/api/payments/access");
  assert.equal(res.status, 200);
  assert.equal(res.json.data.hasAccess, true);
  assert.equal(res.json.data.status, "approved");
});
