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

  async currentRaster(id, version) {
    return db(TABLE).select("mime_type", "bytes")
      .where({ drive_id: id, source_modified_time: version })
      .whereRaw("octet_length(bytes) between 1 and ?", [512 * 1024]).first();
  },

  // A delayed fill must never overwrite a newer or same-version private raster.
  async storePage(id, version, bytes) {
    await db(TABLE).insert({ drive_id: id, source_modified_time: version,
      generated_at: new Date(), mime_type: "image/webp", bytes })
      .onConflict("drive_id").merge(["mime_type", "bytes", "generated_at", "source_modified_time"])
      .whereRaw("(drive_thumbnails.source_modified_time IS NULL OR drive_thumbnails.source_modified_time < excluded.source_modified_time)");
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
