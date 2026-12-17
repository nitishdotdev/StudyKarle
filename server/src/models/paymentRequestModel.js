const db = require("../config/db");

const TABLE = "payment_requests";

function query(trx) {
  return trx || db;
}

const PUBLIC_COLUMNS = [
  "id",
  "user_id",
  "payment_reference",
  "amount_rupees",
  "currency",
  "upi_id",
  "payee_name",
  "status",
  "utr",
  "proof_mime_type",
  "proof_filename",
  "proof_size_bytes",
  "submitted_at",
  "reviewed_at",
  "reviewed_by",
  "review_note",
  "created_at",
  "updated_at",
];

const METADATA_COLUMNS = PUBLIC_COLUMNS.concat([
  "guest_email", "guest_name", "requested_drive_id", "provisioning_status",
  "provisioned_at", "credentials_sent_at", "source_course_slug",
]);

function metadataColumns(connection, table = TABLE) {
  return METADATA_COLUMNS.map((column) => table + "." + column).concat(
    connection.raw("?? IS NOT NULL AS proof_bytes_present", [table + ".proof_bytes"])
  );
}

module.exports = {
  async create(data, trx) {
    const rows = await query(trx)(TABLE)
      .insert({
        user_id: data.user_id,
        guest_email: data.guest_email || null,
        guest_name: data.guest_name || null,
        requested_drive_id: data.requested_drive_id || null,
        payment_reference: data.payment_reference,
        amount_rupees: data.amount_rupees,
        currency: data.currency || "INR",
        upi_id: data.upi_id || null,
        payee_name: data.payee_name || null,
        status: data.status || "pending",
        utr: data.utr || null,
        proof_bytes: data.proof_bytes || null,
        proof_mime_type: data.proof_mime_type || null,
        proof_filename: data.proof_filename || null,
        proof_size_bytes: data.proof_size_bytes || null,
        submitted_at: data.submitted_at || null,
        provisioning_status: data.provisioning_status || "not_required",
      })
      .returning(METADATA_COLUMNS);
    return rows[0];
  },

  async findById(id, trx) {
    const connection = query(trx);
    return connection(TABLE).where({ id }).first(metadataColumns(connection));
  },

  // Only the authenticated administrator screenshot route should fetch the bytea.
  async findProofById(id) {
    return db(TABLE).where({ id }).first("proof_bytes", "proof_mime_type", "proof_filename");
  },

  async findByReference(ref) {
    return db(TABLE).where({ payment_reference: ref }).first("submitted_at", "requested_drive_id");
  },

  async findLatestByUser(userId) {
    return db(TABLE).where({ user_id: userId }).orderBy("id", "desc").first(metadataColumns(db));
  },

  async findPendingByEmail(email) {
    return db(TABLE).whereRaw("lower(guest_email) = lower(?)", [email]).where({ status: "pending" }).orderBy("id", "desc").first(metadataColumns(db));
  },

  async findByUser(userId) {
    return db(TABLE)
      .select(PUBLIC_COLUMNS)
      .where({ user_id: userId })
      .orderBy("id", "desc");
  },

  async list(filters) {
    const query = db(TABLE)
      .leftJoin("users", "users.id", "payment_requests.user_id")
      .leftJoin("payment_welcome_deliveries as welcome", "welcome.payment_id", "payment_requests.id")
      .select(
        PUBLIC_COLUMNS.map(function (col) {
          return "payment_requests." + col;
        }).concat([
          "users.name as student_name",
          "users.email as student_email",
          "users.must_change_password",
          "payment_requests.guest_email",
          "payment_requests.guest_name",
          "payment_requests.requested_drive_id",
          "payment_requests.provisioning_status",
          "payment_requests.provisioned_at",
          "payment_requests.credentials_sent_at",
          "welcome.kind as welcome_kind",
          "welcome.status as welcome_status",
          "welcome.sent_at as welcome_sent_at",
          "welcome.expires_at as welcome_expires_at",
          "welcome.last_attempt_at as welcome_last_attempt_at",
          "welcome.consumed_at as welcome_consumed_at",
        ])
      )
      .orderBy("payment_requests.id", "desc");
    if (filters && filters.status) {
      query.where("payment_requests.status", filters.status);
    }
    if (filters && filters.email) {
      query.andWhereRaw("position(lower(?) in lower(coalesce(users.email, payment_requests.guest_email))) > 0", [filters.email]);
    }
    if (filters && filters.id) {
      query.where("payment_requests.id", filters.id);
    }
    return query;
  },

  async update(id, patch, trx) {
    const data = Object.assign({}, patch, { updated_at: new Date() });
    const rows = await query(trx)(TABLE).where({ id: id }).update(data).returning(METADATA_COLUMNS);
    return rows[0] || null;
  },

  async markCredentialsSent(id, trx) {
    return this.update(id, { credentials_sent_at: new Date() }, trx);
  },
};
