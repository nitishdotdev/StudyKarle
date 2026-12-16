/**
 * Accessors for the `drive_nodes` mirror — the canonical representation of the
 * linked Google Drive folder tree. StudyKarle's folder/file UI reads all of its
 * hierarchy from this table, never from the legacy years/semesters/subjects/
 * units/notes tables.
 */

const db = require("../config/db");
const { exclude } = require("../services/academicReviewHold");

const TABLE = "drive_nodes";

function libraryRows(root) {
  return db.withRecursive("public_library", (query) => {
    query.select("drive_id", "parent_drive_id", "name", "kind", "modified_time")
      .from(TABLE)
      .where("parent_drive_id", root)
      .modify(exclude, "drive_id")
      .whereNot("drive_id", root)
      .union((child) => {
        child.select("node.drive_id", "node.parent_drive_id", "node.name", "node.kind", "node.modified_time")
          .from({ node: TABLE })
          .join({ parent: "public_library" }, "node.parent_drive_id", "parent.drive_id")
          .where("parent.kind", "folder")
          .modify(exclude, "node.drive_id")
          .whereNot("node.drive_id", root);
      });
  }).from("public_library");
}

module.exports = {
  libraryRows,
  async findById(nodeId) {
    return db(TABLE).modify(exclude, "drive_id").where({ drive_id: nodeId }).first();
  },

  async findFolderById(nodeId) {
    return db(TABLE).modify(exclude, "drive_id").where({ drive_id: nodeId, kind: "folder" }).first();
  },

  async findFileById(nodeId) {
    return db(TABLE).modify(exclude, "drive_id").where({ drive_id: nodeId, kind: "file" }).first();
  },

  async findFilesByIds(ids) {
    const list = (ids || []).filter(Boolean);
    if (!list.length) return [];
    return db(TABLE).modify(exclude, "drive_id").whereIn("drive_id", list).andWhere({ kind: "file" });
  },

  // Batch lookup of nodes of any kind (folders and files) by Drive id, so list
  // endpoints can load every row in one query instead of one query per row.
  async findByIds(ids) {
    const list = (ids || []).filter(Boolean);
    if (!list.length) return [];
    return db(TABLE).modify(exclude, "drive_id").whereIn("drive_id", list);
  },

  // Direct children of a Drive folder, in the order Drive returned them
  // (folders and files interleaved by name, as Google Drive displays them).
  async findChildren(parentDriveId) {
    return db(TABLE)
      .where({ parent_drive_id: parentDriveId })
      .modify(exclude, "drive_id")
      .orderBy("position", "asc")
      .orderBy("name", "asc");
  },

  // Folders from the root down to (but excluding) the given node. Used to
  // rebuild breadcrumbs on deep links / refreshes without parsing the URL.
  async findAncestors(nodeId, known = {}) {
    const ancestors = [];
    const seen = new Set();
    // Request-local exact rows, not a persisted cache. Unseeded reads still
    // consult the database, including all higher ancestors and the SEO root check.
    let current = known.node?.drive_id === nodeId ? known.node : await this.findById(nodeId);
    const knownParentId = current?.parent_drive_id;
    const knownParent = Object.hasOwn(known, "parent") && known.node === current &&
      (known.parent === null || known.parent?.drive_id === knownParentId);

    while (
      current &&
      current.parent_drive_id &&
      !seen.has(current.parent_drive_id)
    ) {
      seen.add(current.parent_drive_id);
      const parent = knownParent && current.parent_drive_id === knownParentId
        ? known.parent : await this.findById(current.parent_drive_id);
      if (!parent) break;
      ancestors.unshift({ nodeId: parent.drive_id, name: parent.name });
      current = parent;
    }

    return ancestors;
  },

  async findAncestorsForNodes(nodes) {
    const parents = new Map();
    let frontier = new Set(nodes.map((node) => node.parentDriveId).filter(Boolean));
    while (frontier.size) {
      const ids = [...frontier];
      for (const id of ids) parents.set(id, null);
      const rows = await db(TABLE).whereIn("drive_id", ids)
        .select("drive_id", "parent_drive_id", "name");
      for (const row of rows) parents.set(row.drive_id, row);
      frontier = new Set(rows.map((row) => row.parent_drive_id)
        .filter((id) => id && !parents.has(id)));
    }

    return new Map(nodes.map(function (node) {
      const ancestors = [];
      const seen = new Set([node.nodeId]);
      let parent = parents.get(node.parentDriveId);
      while (parent && !seen.has(parent.drive_id)) {
        seen.add(parent.drive_id);
        ancestors.unshift({ nodeId: parent.drive_id, name: parent.name });
        parent = parents.get(parent.parent_drive_id);
      }
      return [node.nodeId, ancestors];
    }));
  },

  async countAll() {
    const result = await db(TABLE).count("id as count").first();
    return Number(result.count);
  },

  async countByKind(kind) {
    const result = await db(TABLE).where({ kind: kind }).count("id as count").first();
    return Number(result.count);
  },

  async search(query, params) {
    const like = "%" + String(query || "").replace(/[%_]/g, " ") + "%";
    const builder = db(TABLE)
      .modify(exclude, "drive_id")
      .select(
        "drive_id",
        "parent_drive_id",
        "name",
        "mime_type",
        "kind",
        "depth",
        "path",
        "size_bytes",
        "created_time",
        "modified_time"
      )
      .where(function () {
        this.whereILike("name", like).orWhereILike("path", like);
      });

    if (params?.libraryRoot) {
      builder.whereIn("drive_id", libraryRows(params.libraryRoot).select("drive_id"));
    }
    if (params?.kind) {
      builder.andWhere("kind", params.kind);
    }
    // Exact and prefix name matches sort first, so the bounded candidate window
    // (see searchService.collectCandidates) keeps them even when many other matches
    // sort earlier alphabetically. Ties fall back to name and drive_id for stable paging.
    const term = String(query || "").replace(/[%_]/g, " ").trim().toLowerCase();
    builder
      .orderByRaw(
        "CASE WHEN lower(name) = ? THEN 0 WHEN lower(name) LIKE ? THEN 1 ELSE 2 END",
        [term, term + "%"]
      )
      .orderBy("name", "asc")
      .orderBy("drive_id", "asc");
    if (params && params.limit) {
      builder.limit(params.limit).offset(params.offset || 0);
    }
    return builder;
  },
};
