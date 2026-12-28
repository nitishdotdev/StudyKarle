const yearScope = require("./yearScopeService");

function normalizeSearchText(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokens(value) {
  return normalizeSearchText(value).split(" ").filter(Boolean);
}

// searchValidator accepts 100 characters. No edit path costing at most
// three can reach a title longer than 103 or stray farther than three
// cells from the diagonal. Return 4 for all out-of-budget comparisons.
const MAX_QUERY = 100;
const BUDGET = 3;
function levenshtein(a, b) {
  if (a === b) return 0;
  if (a.length > MAX_QUERY || Math.abs(a.length - b.length) > BUDGET) return BUDGET + 1;
  let prev = new Uint8Array(MAX_QUERY + BUDGET + 1);
  let curr = new Uint8Array(MAX_QUERY + BUDGET + 1);
  for (let j = 0; j <= BUDGET; j++) prev[j] = j;
  for (let i = 1; i <= MAX_QUERY; i++) {
    if (i > a.length) break;
    curr[0] = i;
    let minimum = i;
    for (let offset = -BUDGET; offset <= BUDGET; offset++) {
      const j = i + offset;
      if (j < 1 || j > b.length) continue;
      // The outermost cell has only two predecessors inside the band.
      curr[j] = Math.min(
        offset === BUDGET ? BUDGET + 1 : prev[j] + 1,
        offset === -BUDGET ? BUDGET + 1 : curr[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
      minimum = Math.min(minimum, curr[j]);
    }
    if (minimum > BUDGET) return BUDGET + 1;
    const temp = prev;
    prev = curr;
    curr = temp;
  }
  return Math.min(prev[b.length], BUDGET + 1);
}

function acronym(value) {
  return tokens(value)
    .map(function (part) {
      return part.charAt(0);
    })
    .join("");
}

function scoreSearchHit(query, hit) {
  const q = normalizeSearchText(query);
  const title = normalizeSearchText(hit && hit.title);
  const path = normalizeSearchText(hit && hit.path);
  const description = normalizeSearchText(hit && hit.description);
  if (!q || !hit) {
    return { rank: 0, reason: null };
  }

  if (title === q) {
    return {
      rank: hit.kind === "folder" ? 100 : 95,
      reason: "exact",
    };
  }
  if (title.startsWith(q + " ") || title.startsWith(q)) {
    return { rank: 80, reason: "prefix" };
  }
  if (title.indexOf(q) !== -1) {
    return { rank: 60, reason: "contains" };
  }
  if (acronym(title) === q) {
    return { rank: 50, reason: "acronym" };
  }
  if (path.indexOf(q) !== -1 || description.indexOf(q) !== -1) {
    return { rank: 40, reason: "path" };
  }

  const distance = levenshtein(q, title);
  const maxLen = Math.max(q.length, title.length);
  const allowed = maxLen <= 12 ? 2 : 3;
  if (distance > 0 && distance <= allowed) {
    return { rank: 25, reason: "fuzzy" };
  }

  const qTokens = tokens(q);
  const titleTokens = tokens(title);
  const overlap = qTokens.filter(function (qt) {
    return titleTokens.some(function (tt) {
      return tt === qt || levenshtein(qt, tt) <= 1;
    });
  }).length;
  if (overlap && overlap === qTokens.length && qTokens.length > 0) {
    return { rank: 20, reason: "tokens" };
  }

  return { rank: 0, reason: null };
}

function sortSearchHits(hits, query) {
  if (!Array.isArray(hits)) return [];
  return hits
    .map(hit => ({ hit, rank: scoreSearchHit(query, hit).rank }))
    .filter(row => row.rank > 0)
    .sort((a, b) => {
      if (a.rank !== b.rank) return b.rank - a.rank;
      const left = String(a.hit.title || "");
      const right = String(b.hit.title || "");
      return left.length - right.length || left.localeCompare(right);
    })
    .map(row => row.hit);
}

function dedupeSearchHits(driveHits, noteHits) {
  const drive = Array.isArray(driveHits) ? driveHits.slice() : [];
  const seen = {};
  drive.forEach(function (hit) {
    if (hit && hit.nodeId) seen[String(hit.nodeId)] = true;
  });
  const notes = (Array.isArray(noteHits) ? noteHits : []).filter(function (hit) {
    const driveId = hit && (hit.driveFileId || hit.drive_file_id);
    if (!driveId) return true;
    return !seen[String(driveId)];
  });
  return drive.concat(notes);
}

function classifyAcademicYear(name) {
  const protectedYear = yearScope.classifyYearFolder(name);
  if (protectedYear) return protectedYear;
  const normalized = yearScope.normalizeName(name);
  if (/^(year\s*3|3rd\s*year|third\s*year|y3)$/.test(normalized)) return 3;
  if (/^(year\s*4|4th\s*year|fourth\s*year|y4)$/.test(normalized)) return 4;
  return null;
}

function academicYearFromPath(path, kind, folderName) {
  if (kind === "folder" && folderName) {
    const fromName = classifyAcademicYear(folderName);
    if (fromName) return fromName;
  }
  const parts = String(path || "").split("/").filter(Boolean);
  if (kind === "file" && parts.length > 0) {
    parts.pop();
  }
  for (let i = 0; i < parts.length; i++) {
    const year = classifyAcademicYear(parts[i]);
    if (year) return year;
  }
  return null;
}

function isPdfHit(hit) {
  const mime = String((hit && hit.mimeType) || "").toLowerCase();
  const title = String((hit && hit.title) || "").toLowerCase();
  const fileType = String((hit && hit.fileType) || (hit && hit.file_type) || "").toLowerCase();
  return mime.indexOf("pdf") !== -1 || fileType === "pdf" || /\.pdf$/.test(title);
}

function applySearchFilters(hits, filters) {
  const rows = Array.isArray(hits) ? hits : [];
  const kind = filters && filters.kind;
  const year = filters && filters.year != null && filters.year !== "" ? Number(filters.year) : null;
  const type = filters && filters.type;
  return rows.filter(function (hit) {
    if (kind && hit.kind !== kind) return false;
    if (year) {
      const hitYear =
        hit.academicYear != null
          ? Number(hit.academicYear)
          : academicYearFromPath(hit.path, hit.kind, hit.title);
      if (hitYear !== year) return false;
    }
    if (type === "pdf" && !isPdfHit(hit)) return false;
    return true;
  });
}

function paginateSearchHits(hits, params) {
  const rows = Array.isArray(hits) ? hits : [];
  const page = Math.max(1, (params && params.page) || 1);
  const limit = Math.max(1, (params && params.limit) || 12);
  const total = rows.length;
  const offset = (page - 1) * limit;
  return {
    items: rows.slice(offset, offset + limit),
    total: total,
    page: page,
    limit: limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

function suggestCorrection(query, corpus) {
  const q = normalizeSearchText(query);
  if (!q || q.length <= 3 || !Array.isArray(corpus) || !corpus.length) {
    return null;
  }
  let best = null;
  let bestScore = Infinity;
  for (let i = 0; i < corpus.length; i++) {
    const candidate = String(corpus[i] || "").trim();
    const n = normalizeSearchText(candidate);
    if (!n || n === q) continue;
    const distance = levenshtein(q, n);
    const maxLen = Math.max(q.length, n.length);
    const allowed = maxLen <= 12 ? 2 : 3;
    if (distance === 0 || distance > allowed) continue;
    const tokenOverlap = tokens(q).filter(function (t) {
      return n.indexOf(t) !== -1;
    }).length;
    const score = distance - tokenOverlap * 0.25;
    if (score < bestScore) {
      bestScore = score;
      best = candidate;
    }
  }
  return best;
}

module.exports = {
  normalizeSearchText,
  scoreSearchHit,
  sortSearchHits,
  dedupeSearchHits,
  academicYearFromPath,
  applySearchFilters,
  paginateSearchHits,
  suggestCorrection,
};
