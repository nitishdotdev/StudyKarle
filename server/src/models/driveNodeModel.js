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

// UNION deduplicates shared parents and terminates cycles. Keep depth and
// traversal order out of the recursive rows so revisits compare equal.
// Single-node reads retain review exclusions. Batch classification still
// sees the complete ancestry, including year folders above a held node.
async function parentRows(ids, excludeHeld) {
  const starts = [...new Set(ids.filter(Boolean))];
  if (!starts.length) return new Map();
  const selectNode = query => {
    query.from({ node: TABLE }).select("node.drive_id", "node.parent_drive_id", "node.name");
    if (excludeHeld) query.modify(exclude, "node.drive_id");
  };
  const rows = await db.withRecursive("parents", query => {
    query.modify(selectNode).whereIn("node.drive_id", starts).union(next => {
      next.modify(selectNode).join("parents", "parents.parent_drive_id", "node.drive_id");
    });
  }).from("parents");
  return new Map(rows.map(row => [row.drive_id, row]));
}

function chain(parents, parentId, skipId) {
  const seen = new Set([skipId]);
  const result = [];
  let row = parents.get(parentId);
  while (row && !seen.has(row.drive_id)) {
    seen.add(row.drive_id);
    result.push({ nodeId: row.drive_id, name: row.name });
    row = parents.get(row.parent_drive_id);
  }
  return result.reverse();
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

  async findAncestors(nodeId, known = {}) {
    const node = known.node?.drive_id === nodeId ? known.node : await this.findById(nodeId);
    if (!node?.parent_drive_id) return [];
    const parent = known.node === node ? known.parent : undefined;
    if (parent === null) return [];
    const reuse = parent?.drive_id === node.parent_drive_id;
    const start = reuse ? parent.parent_drive_id : node.parent_drive_id;
    const parents = await parentRows([start], true);
    if (reuse) parents.set(parent.drive_id, parent);
    return chain(parents, node.parent_drive_id);
  },

  async findAncestorsForNodes(nodes) {
    const parents = await parentRows(nodes.map(node => node.parentDriveId), false);
    return new Map(nodes.map(node => [
      node.nodeId, chain(parents, node.parentDriveId, node.nodeId),
    ]));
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
