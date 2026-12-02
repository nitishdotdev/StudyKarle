const db = require("../config/db");

const TABLE = "password_reset_authorizations";

module.exports = {
  async create(data, trx) {
    const rows = await (trx || db)(TABLE)
      .insert({
        user_id: data.userId,
        token_hash: data.tokenHash,
        expires_at: data.expiresAt,
      })
      .returning("*");
    return rows[0];
  },

  async findValidByHash(tokenHash) {
    return db(TABLE)
      .where({ token_hash: tokenHash })
      .whereNull("consumed_at")
      .where("expires_at", ">", db.fn.now())
      .first();
  },

  // Atomically claims a token. Resolves to the number of rows changed, so a
  // caller that gets 0 lost the race (or the token expired) and must not proceed.
  async consume(id, trx) {
    return (trx || db)(TABLE)
      .where({ id: id })
      .whereNull("consumed_at")
      .where("expires_at", ">", db.raw("clock_timestamp()"))
      .update({ consumed_at: db.fn.now() });
  },

  async consumeAllForUser(userId, trx) {
    return (trx || db)(TABLE)
      .where({ user_id: userId })
      .whereNull("consumed_at")
      .update({ consumed_at: db.fn.now() });
  },
};
