function normalizeName(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function classifyYearFolder(name) {
  const n = normalizeName(name);
  if (!n) return null;
  if (/^(year\s*0*1|1st\s*year|first\s*year|y0*1)$/.test(n)) return 1;
  if (/^(year\s*0*2|2nd\s*year|second\s*year|y0*2)$/.test(n)) return 2;
  if (/^(year\s*0*3|3rd\s*year|third\s*year|y0*3)$/.test(n)) return 3;
  if (/^(year\s*0*4|4th\s*year|fourth\s*year|y0*4)$/.test(n)) return 4;
  return null;
}

function isAcademicYearFolderName(name) {
  return classifyYearFolder(name) !== null;
}

function isProtectedByAncestry(ancestors) {
  const list = Array.isArray(ancestors) ? ancestors : [];
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    const name = item && typeof item === "object" ? item.name : item;
    if (classifyYearFolder(name) !== null) return true;
  }
  return false;
}

function folderNamesFromPath(path, kind) {
  const raw = String(path || "");
  if (!raw) return [];
  const parts = raw.split("/").filter(Boolean);
  if (kind === "file" && parts.length > 0) {
    parts.pop();
  }
  return parts;
}

function isProtectedNode(node) {
  if (!node) return false;
  if (node.kind === "folder" && isAcademicYearFolderName(node.name)) {
    return true;
  }
  if (isProtectedByAncestry(node.ancestors)) {
    return true;
  }
  const folders = folderNamesFromPath(node.path, node.kind);
  for (let i = 0; i < folders.length; i++) {
    if (isAcademicYearFolderName(folders[i])) return true;
  }
  return false;
}

module.exports = {
  normalizeName,
  classifyYearFolder,
  isAcademicYearFolderName,
  isProtectedByAncestry,
  isProtectedNode,
};
