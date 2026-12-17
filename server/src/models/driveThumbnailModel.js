const db = require("../config/db");

const TABLE = "drive_thumbnails";

module.exports = {
  async findByDriveId(driveId, sourceModifiedTime) {
    const query = db(TABLE)
      .select("mime_type", "bytes", "source_modified_time")
      .where({ drive_id: driveId });
    const revision = sourceModifiedTime && new Date(sourceModifiedTime);
    if (revision && Number.isFinite(revision.getTime())) {
      query.where(function () {
        this.where("source_modified_time", revision).orWhereNull("source_modified_time");
      });
    }
    return query.first();
  },

  async upsert(data) {
    // Only the thumbnail read path needs its binary result. Insert/update
    // atomically on the existing unique key without reading the old payload.
    await db(TABLE).insert({
      drive_id: data.drive_id,
      mime_type: data.mime_type,
      bytes: data.bytes,
      source_modified_time: data.source_modified_time || null,
      generated_at: new Date(),
    }).onConflict("drive_id").merge(["mime_type", "bytes", "source_modified_time", "generated_at"]);
  },
};
