import { discardLegacyCacheKeys, isApplicationUuid, isSupportedCacheVersion, useUuidCache } from "./recentResources.js";
const LIST_PREFIX = "studykarle:notes:";
const ITEM_PREFIX = "studykarle:note:";
const UUID_LIST_PREFIX = "studykarle:notes-uuid-v4:";
const UUID_ITEM_PREFIX = "studykarle:note-uuid-v4:";
export function invalidateLegacyOfflineNotes(storage = defaultStorage()) {
  discardLegacyCacheKeys(storage, (key) => key.startsWith(LIST_PREFIX) || key.startsWith(ITEM_PREFIX));
}
function strictMode(options, storage) {
  const strict = useUuidCache(options);
  if (strict) invalidateLegacyOfflineNotes(storage);
  return strict;
}
function legacyNoteId(value) {
  if (typeof value !== "string" && typeof value !== "number") return false;
  const id = String(value);
  return /^[1-9][0-9]{0,15}$/.test(id) && Number.isSafeInteger(Number(id));
}
function array(value) { return Array.isArray(value) ? value : []; }

function defaultStorage() {
  try { return typeof window === "undefined" ? null : window.localStorage || null; }
  catch (_) { return null; }
}
function storageFor(options) {
  try { return (options && options.storage) || defaultStorage(); }
  catch (_) { return null; }
}

function hasUserId(userId) {
  return userId != null && String(userId) !== "";
}

function sanitizeNote(note, strict) {
  if (!note || typeof note !== "object" || note.id == null || note.id === "" || (strict && !legacyNoteId(note.id))) {
    return null;
  }
  return {
    id: String(note.id),
    title: typeof note.title === "string" ? note.title : "",
    description: typeof note.description === "string" ? note.description : "",
    subject_name: typeof note.subject_name === "string" ? note.subject_name : "",
    semester_label: typeof note.semester_label === "string" ? note.semester_label : "",
    size_bytes: typeof note.size_bytes === "number" ? note.size_bytes : 0,
    page_count: typeof note.page_count === "number" ? note.page_count : 0,
    created_at: typeof note.created_at === "string" ? note.created_at : "",
    protected: !!note.protected,
    canPreview: note.canPreview !== false,
    canDownload: strict ? false : !!note.canDownload,
    accessCode: strict ? null : typeof note.accessCode === "string" ? note.accessCode : null,
  };
}

function sanitizeFile(file, strict) {
  if (!file || typeof file !== "object" || file.driveId == null || file.driveId === "" || (strict && !isApplicationUuid(file.driveId))) {
    return null;
  }
  return {
    driveId: strict ? file.driveId.toLowerCase() : String(file.driveId),
    name: typeof file.name === "string" ? file.name : "",
    size_bytes: typeof file.size_bytes === "number" ? file.size_bytes : 0,
    modified_time: typeof file.modified_time === "string" ? file.modified_time : "",
    protected: !!file.protected,
    canPreview: file.canPreview !== false,
    canDownload: strict ? false : !!file.canDownload,
    accessCode: strict ? null : typeof file.accessCode === "string" ? file.accessCode : null,
  };
}

function writeJson(storage, key, value) {
  try {
    storage.setItem(key, JSON.stringify(value));
    return true;
  } catch (err) {
    return false;
  }
}

function readJson(storage, key) {
  let raw = null;
  try {
    raw = storage.getItem(key);
  } catch (err) {
    return null;
  }
  if (!raw) {
    return null;
  }
  try {
    return JSON.parse(raw);
  } catch (err) {
    return null;
  }
}

export function putCachedNotes(userId, payload, options) {
  if (!isSupportedCacheVersion(options)) return false;
  const storage = storageFor(options);
  if (!storage || !hasUserId(userId)) {
    return false;
  }
  const strict = strictMode(options, storage);
  const notes = array(payload && payload.notes).map((note) => sanitizeNote(note, strict)).filter(Boolean);
  const files = array(payload && payload.files).map((file) => sanitizeFile(file, strict)).filter(Boolean);
  return writeJson(storage, (strict ? UUID_LIST_PREFIX : LIST_PREFIX) + String(userId), {
    savedAt: (options && options.now) || Date.now(),
    notes: notes,
    files: files,
  });
}

export function readCachedNotes(userId, options) {
  if (!isSupportedCacheVersion(options)) return null;
  const storage = storageFor(options);
  if (!storage || !hasUserId(userId)) {
    return null;
  }
  const strict = strictMode(options, storage);
  const key = (strict ? UUID_LIST_PREFIX : LIST_PREFIX) + String(userId);
  const parsed = readJson(storage, key);
  if (!parsed) {
    if (strict) { try { storage.removeItem(key); } catch (_) {} }
    return null;
  }
  const notes = array(parsed.notes).map((note) => sanitizeNote(note, strict)).filter(Boolean);
  const files = array(parsed.files).map((file) => sanitizeFile(file, strict)).filter(Boolean);
  const savedAt = strict ? (Number.isFinite(parsed.savedAt) ? parsed.savedAt : 0) : parsed.savedAt || 0;
  if (strict) {
    const clean = { savedAt, notes, files };
    if (JSON.stringify(clean) !== JSON.stringify(parsed)) writeJson(storage, key, clean);
  }
  return { notes, files, source: "cached", savedAt };
}

export function putCachedNote(userId, note, options) {
  if (!isSupportedCacheVersion(options)) return false;
  const storage = storageFor(options);
  const strict = strictMode(options, storage);
  const clean = sanitizeNote(note, strict);
  if (!storage || !hasUserId(userId) || !clean) {
    return false;
  }
  return writeJson(storage, (strict ? UUID_ITEM_PREFIX : ITEM_PREFIX) + String(userId) + ":" + clean.id, {
    savedAt: (options && options.now) || Date.now(),
    note: clean,
  });
}

export function readCachedNote(userId, noteId, options) {
  if (!isSupportedCacheVersion(options)) return null;
  const storage = storageFor(options);
  if (!storage || !hasUserId(userId) || noteId == null || noteId === "") {
    return null;
  }
  const strict = strictMode(options, storage);
  if (strict && !legacyNoteId(noteId)) return null;
  const key = (strict ? UUID_ITEM_PREFIX : ITEM_PREFIX) + String(userId) + ":" + String(noteId);
  const parsed = readJson(storage, key);
  const note = parsed && sanitizeNote(parsed.note, strict);
  if (!note || (strict && note.id !== String(noteId))) {
    if (strict) { try { storage.removeItem(key); } catch (_) {} }
    return null;
  }
  const savedAt = strict ? (Number.isFinite(parsed.savedAt) ? parsed.savedAt : 0) : parsed.savedAt || 0;
  if (strict) {
    const clean = { savedAt, note };
    if (JSON.stringify(clean) !== JSON.stringify(parsed)) writeJson(storage, key, clean);
  }
  return { note, source: "cached", savedAt };
}

export function clearCachedNotes(userId, options) {
  if (!isSupportedCacheVersion(options)) return ;
  const storage = storageFor(options);
  if (!storage || !hasUserId(userId)) {
    return;
  }
  const strict = strictMode(options, storage);
  const cached = readCachedNotes(userId, options);
  try {
    storage.removeItem((strict ? UUID_LIST_PREFIX : LIST_PREFIX) + String(userId));
  } catch (err) {}
  if (strict) {
    discardLegacyCacheKeys(storage, (key) => key.startsWith(UUID_ITEM_PREFIX + String(userId) + ":"));
    return;
  }
  if (cached && cached.notes) {
    cached.notes.forEach(function (note) {
      try {
        storage.removeItem(ITEM_PREFIX + String(userId) + ":" + note.id);
      } catch (err) {}
    });
  }
}

export function describeDataFreshness(input) {
  if (input && input.source === "cached") {
    return {
      source: "cached",
      label: "Showing notes saved on this device.",
    };
  }
  return {
    source: "live",
    label: null,
  };
}
