const { createHash } = require("node:crypto");
function config(env, now) {
  const raw = env.PRIVATE_THUMBNAIL_PREFLIGHT;
  if (env.NODE_ENV !== "production" || !raw || raw.length > 2048) return null;
  try {
    const c = JSON.parse(raw);
    const ids = [c.sourceId, c.parentId, c.folderId];
    const until = Date.parse(c.until);
    const reserved = [env.GOOGLE_DRIVE_FOLDER_ID, env.GOOGLE_COMMUNITY_REVIEW_FOLDER_ID,
      ...Object.entries(env).filter(([key]) => /^(?:PRIVATE_|GOOGLE_).*FOLDER_ID$/.test(key)).map(([, value]) => value)];
    if (!env.GOOGLE_DRIVE_FOLDER_ID || reserved.includes(c.folderId) ||
        !ids.every(x => typeof x === "string" && /^[A-Za-z0-9_-]{10,180}$/.test(x)) ||
        new Set(ids).size !== 3 || typeof c.ownerDigest !== "string" || !/^[a-f0-9]{64}$/.test(c.ownerDigest) ||
        !Number.isFinite(until) || c.until !== new Date(until).toISOString() || until <= now || until - now > 900000) return null;
    return c;
  } catch { return null; }
}

const decimal = value => typeof value === "string" && /^\d{1,23}$/.test(value) ? BigInt(value) : null;
const namedOnly = acl => !acl?.nextPageToken && Array.isArray(acl?.permissions) && acl.permissions.length > 0 &&
  acl.permissions.every(p => p?.type === "user" && typeof p.id === "string" && !p.deleted &&
    !p.pendingOwner && !p.expirationTime && ["owner", "writer", "reader", "commenter"].includes(p.role));

function createThumbnailPreflight({ env, getDriveClient, now = Date.now }) {
  let started = false;
  return async () => {
    const c = config(env, now());
    if (!c || started) return null;
    started = true;
    const options = { signal: AbortSignal.timeout(7000), timeout: 7000, retry: false };
    try {
      const drive = getDriveClient();
      const { data: about } = await drive.about.get({ fields: "user(permissionId),storageQuota(limit,usage)" }, options);
      const who = about?.user?.permissionId;
      if (typeof who !== "string" || createHash("sha256").update(who).digest("hex") !== c.ownerDigest) return { status: "identity-not-verified" };
      const metadata = (fileId, fields) => drive.files.get({ fileId, fields }, options);
      const acl = fileId => drive.permissions.list({ fileId, pageSize: 100,
        fields: "nextPageToken,permissions(id,type,role,deleted,pendingOwner,expirationTime)" }, options);
      const [{ data: source }, { data: folder }, { data: root }, { data: sourceAcl }, { data: folderAcl }] = await Promise.all([
        metadata(c.sourceId, "mimeType,parents,version,modifiedTime,trashed,driveId,capabilities(canDownload)"),
        metadata(c.folderId, "mimeType,parents,trashed,driveId,capabilities(canAddChildren)"),
        metadata("root", "id"), acl(c.sourceId), acl(c.folderId),
      ]);
      const modifiedTime = typeof source?.modifiedTime === "string" ? Date.parse(source.modifiedTime) : NaN;
      if (source?.mimeType !== "application/pdf" || source.trashed !== false || source.driveId ||
          source.parents?.length !== 1 || source.parents[0] !== c.parentId || source.capabilities?.canDownload !== true ||
          decimal(source.version) === null || !Number.isFinite(modifiedTime) || !namedOnly(sourceAcl) ||
          sourceAcl.permissions.filter(p => p.role === "owner").length !== 1 ||
          !sourceAcl.permissions.some(p => p.id === who)) return { status: "source-not-verified" };
      if (folder?.mimeType !== "application/vnd.google-apps.folder" || folder.trashed !== false || folder.driveId ||
          folder.parents?.length !== 1 || !root?.id || folder.parents[0] !== root.id ||
          folder.capabilities?.canAddChildren !== true || !namedOnly(folderAcl) ||
          folderAcl.permissions.length !== 1 || folderAcl.permissions[0].id !== who ||
          folderAcl.permissions[0].role !== "owner") return { status: "destination-not-verified" };
      const limit = decimal(about.storageQuota?.limit), usage = decimal(about.storageQuota?.usage);
      if (limit === null || usage === null || limit - usage < 229376n) return { status: "capacity-not-verified" };
      return { status: "verified", version: source.version, modifiedTime: new Date(modifiedTime).toISOString() };
    } catch {
      return { status: "provider-check-failed" };
    }
  };
}
module.exports = { createThumbnailPreflight };
