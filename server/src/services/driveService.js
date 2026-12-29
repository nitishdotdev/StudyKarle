const { assertReadable } = require("./academicReviewHold");
const { google } = require("googleapis");
const stream = require("stream");
const env = require("../config/env");
const logger = require("../utils/logger");
const ApiError = require("../utils/ApiError");
const { markerProperties, markedUploadQuery, selectMarkedUpload } = require("./adminUploadProvider");

function getAuth() {
  const oauth2Client = new google.auth.OAuth2(
    env.google.clientId,
    env.google.clientSecret,
    env.google.redirectUri
  );

  oauth2Client.setCredentials({
    refresh_token: env.google.refreshToken,
  });

  return oauth2Client;
}

function getDriveClient() {
  return google.drive({ version: "v3", auth: getAuth() });
}

let boundedPreviewReads = 0;

module.exports = {
  getDriveClient,
  // Lists every permission on the library root and on each node beneath it that
  // is granted to "anyone" or to a whole domain. Used by scripts/verify-library-acl.js.
  async findPublicAccess(rootFolderId) {
    const drive = getDriveClient();
    const targets = [{ driveId: rootFolderId, path: "(library root)" }].concat(
      (await this.walkTree(rootFolderId)).map((node) => ({ driveId: node.driveId, path: node.path }))
    );
    const findings = [];
    for (const target of targets) {
      let pageToken;
      do {
        const response = await drive.permissions.list({
          fileId: target.driveId,
          fields: "nextPageToken,permissions(id,type,role,deleted)",
          pageToken,
        });
        for (const permission of response.data.permissions || []) {
          if (!permission.deleted && (permission.type === "anyone" || permission.type === "domain")) {
            findings.push({ driveId: target.driveId, path: target.path, type: permission.type, role: permission.role });
          }
        }
        pageToken = response.data.nextPageToken;
      } while (pageToken);
    }
    return { checked: targets.length, findings };
  },

  async assertPrivateReviewFolder(folderId, libraryId) {
    if (!folderId || !libraryId || folderId === libraryId) throw new Error("Review folder is not safely configured");
    const drive = getDriveClient();
    const seen = new Set();
    let current = folderId;
    while (current) {
      if (seen.has(current) || current === libraryId) throw new Error("Review folder is inside the library or has invalid ancestry");
      seen.add(current);
      const result = await drive.files.get({ fileId: current, fields: "id,mimeType,parents,driveId,shared,trashed,capabilities(canAddChildren)" });
      const item = result.data;
      if (!item || item.trashed || item.driveId || (current === folderId && (item.mimeType !== "application/vnd.google-apps.folder" || !item.capabilities?.canAddChildren))) throw new Error("Review folder cannot be verified as private and writable");
      let pageToken;
      do {
        const permissions = await drive.permissions.list({ fileId: current, fields: "nextPageToken,permissions(type,deleted)", pageToken });
        if ((permissions.data.permissions || []).some((p) => !p.deleted && (p.type === "anyone" || p.type === "domain"))) throw new Error("Review folder has public or domain-wide access");
        pageToken = permissions.data.nextPageToken;
      } while (pageToken);
      current = item.parents && item.parents[0];
    }
  },
  async uploadFile(buffer, filename, mimeType, customFolderId, operationId) {
    const drive = getDriveClient();
    const bufferStream = new stream.PassThrough();
    bufferStream.end(buffer);

    const parentFolder =
      customFolderId || env.google.driveFolderId || undefined;

    const marked = operationId !== undefined;
    if (marked && (customFolderId || mimeType !== "application/pdf")) throw new TypeError("Invalid administrative upload operation");
    const appProperties = marked ? markerProperties(operationId, env.google.driveFolderId) : null;

    const response = await drive.files.create({
      requestBody: {
        name: filename,
        parents: parentFolder ? [parentFolder] : undefined,
        ...(marked && { appProperties }),
      },
      media: {
        mimeType: mimeType,
        body: bufferStream,
      },
      fields: "id, name, size, mimeType",
    }, marked ? { timeout: 60000, retry: false, signal: AbortSignal.timeout(65000) } : undefined);

    return {
      driveFileId: response.data.id,
      name: response.data.name,
      sizeBytes: Number(response.data.size) || buffer.length,
      mimeType: response.data.mimeType,
    };
  },

  async findAdminUploadByMarker(operationId, expectedSize, sha256) {
    const root = env.google.driveFolderId;
    const result = await getDriveClient().files.list(
      markedUploadQuery(operationId, root), { timeout: 5000, retry: false, signal: AbortSignal.timeout(6000) });
    return selectMarkedUpload(result.data, operationId, root, expectedSize, sha256);
  },

  async readBoundedPreview(fileId, limit) {
    assertReadable(fileId);
    if (boundedPreviewReads >= 2) throw new ApiError(503, "Preview is busy. Try again shortly.");
    boundedPreviewReads++;
    try {
      const response = await getDriveClient().files.get({ fileId, alt: "media" }, {
        responseType: "stream",
        timeout: 10000,
        retry: false,
        signal: AbortSignal.timeout(10000),
      });
      const source = response.data;
      let length = 0;
      const parts = [];
      // Destroy even for a slow upstream; rate limiting alone is not a size guard.
      const timer = setTimeout(() => source.destroy(new ApiError(504, "Preview timed out.")), 10000);
      try {
        for await (const chunk of source) {
          length += chunk.length;
          if (length > limit) throw new ApiError(413, "This file is too large to preview.");
          parts.push(chunk);
        }
        return Buffer.concat(parts, length);
      } finally {
        clearTimeout(timer);
        source.destroy();
      }
    } finally {
      boundedPreviewReads--;
    }
  },

  async streamFile(driveFileId, res, rangeHeader) {
    assertReadable(driveFileId);
    const drive = getDriveClient();
    const requestConfig = { responseType: "stream" };
    if (rangeHeader) {
      requestConfig.headers = { Range: rangeHeader };
    }

    const driveResponse = await drive.files.get(
      { fileId: driveFileId, alt: "media" },
      requestConfig
    );

    // Forward partial content (206) metadata when Google Drive honoured the
    // Range request, so clients (e.g. pdf.js) can fetch a PDF page by page.
    const status = driveResponse.status || 200;
    const headers = driveResponse.headers || {};

    if (status === 206) {
      if (headers["content-range"]) {
        res.setHeader("Content-Range", headers["content-range"]);
      }
      if (headers["content-length"]) {
        res.setHeader("Content-Length", headers["content-length"]);
      }
      res.status(206);
    } else if (status === 200 && headers["content-length"]) {
      res.setHeader("Content-Length", headers["content-length"]);
    }

    return new Promise(function (resolve, reject) {
      driveResponse.data
        .on("end", function () {
          resolve();
        })
        .on("error", function (err) {
          logger.error("Drive stream error for file " + driveFileId, err);
          reject(err);
        })
        .pipe(res);
    });
  },

  async deleteQuarantinedFile(fileId, folderId) {
    const drive = getDriveClient();
    try {
      const { data } = await drive.files.get({
        fileId,
        fields: "parents,capabilities(canDelete)",
      }, { timeout: 10000 });
      if (data.parents?.length !== 1 || data.parents[0] !== folderId || !data.capabilities?.canDelete) {
        throw new Error("The file is outside quarantine or cannot be deleted");
      }
      await drive.files.delete({ fileId }, { timeout: 10000 });
    } catch (error) {
      // A retry can see 404 after Drive deleted the file but before the
      // database committed. The caller has already verified the folder.
      if (Number(error.response?.status ?? error.code) !== 404) throw error;
    }
  },

  async deleteFile(driveFileId) {
    const drive = getDriveClient();
    try {
      await drive.files.delete({ fileId: driveFileId });
    } catch (err) {
      logger.error("Failed to delete Drive file " + driveFileId, err);
    }
  },

  async listFolders(parentFolderId) {
    const drive = getDriveClient();
    const response = await drive.files.list({
      q: `'${parentFolderId}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
      fields: "files(id, name, createdTime)",
      orderBy: "name",
    });
    return response.data.files || [];
  },

  async listPdfsInFolder(folderId) {
    const drive = getDriveClient();
    const response = await drive.files.list({
      q: `'${folderId}' in parents and mimeType = 'application/pdf' and trashed = false`,
      fields: "files(id, name, size, createdTime)",
      orderBy: "name",
    });
    return response.data.files || [];
  },

  async getThumbnail(fileId, { maxBytes, expectedModifiedTime, width = 400 } = {}) {
    const drive = getDriveClient();
    // The metadata call below is the only Drive request this needs: a former
    // one-byte media "range probe" here had its response discarded.
    try {
      const meta = await drive.files.get({
        fileId: fileId,
        fields: "thumbnailLink, hasThumbnail, mimeType, modifiedTime, trashed",
      });
      if (expectedModifiedTime && (meta.data?.trashed || meta.data?.mimeType !== "application/pdf" ||
          Date.parse(meta.data?.modifiedTime) !== Date.parse(expectedModifiedTime))) return null;
      const link = meta.data && meta.data.thumbnailLink;
      if (link) {
        const oauth2 = getAuth();
        const token = await oauth2.getAccessToken();
        const accessToken = token && token.token ? token.token : token;
        const thumbUrl = String(link).replace(/=s\d+$/, "=s" + width);
        const res = await fetch(thumbUrl, {
          headers: accessToken
            ? { Authorization: "Bearer " + accessToken }
            : {},
          ...(maxBytes ? { signal: AbortSignal.timeout(10000) } : {}),
        });
        if (res.ok) {
          let arrayBuf;
          if (maxBytes) {
            const declared = Number(res.headers.get("content-length"));
            if (declared > maxBytes || !res.body) { await res.body?.cancel(); return null; }
            const reader = res.body.getReader();
            const chunks = [];
            let length = 0;
            try {
              for (;;) {
                const { done, value } = await reader.read();
                if (done) break;
                length += value.byteLength;
                if (length > maxBytes) { await reader.cancel(); return null; }
                chunks.push(Buffer.from(value));
              }
            } finally { reader.releaseLock(); }
            arrayBuf = Buffer.concat(chunks, length);
          } else arrayBuf = await res.arrayBuffer();
          const mime =
            res.headers.get("content-type") || "image/png";
          if (String(mime).indexOf("image/") === 0) {
            return { mimeType: mime, buffer: Buffer.from(arrayBuf) };
          }
        }
      }
    } catch (err) {
      logger.error("Drive thumbnailLink fetch failed for " + fileId, err);
    }
    return null;
  },

  async getFileMetadata(fileId) {
    const drive = getDriveClient();
    const response = await drive.files.get({
      fileId,
      fields: "id, name, size, mimeType, parents",
    });
    return response.data;
  },

  // List every non-trashed child (folders AND files) of a Drive folder,
  // following pagination. Only metadata is requested (no media download).
  async listChildren(parentFolderId) {
    const drive = getDriveClient();
    const children = [];
    let pageToken = null;

    do {
      const params = {
        q:
          "'" +
          parentFolderId +
          "' in parents and trashed = false",
        fields:
          "nextPageToken, files(id, name, mimeType, size, createdTime, modifiedTime)",
        orderBy: "name",
        pageSize: 500,
        pageToken: pageToken || undefined,
      };

      const response = await drive.files.list(params);
      const files = response.data.files || [];
      for (let i = 0; i < files.length; i++) {
        children.push(files[i]);
      }
      pageToken = response.data.nextPageToken || null;
    } while (pageToken);

    return children;
  },

  // Recursively walk the folder tree rooted at `rootFolderId`, returning flat
  // nodes annotated with kind (folder/file), depth relative to the root, and
  // the human-readable path. Nodes are emitted breadth-first so parents always
  // precede their children. Throws on any Drive API error so the caller can
  // abort the sync safely instead of persisting a partial tree.
  async walkTree(rootFolderId) {
    const FOLDER_MIME = "application/vnd.google-apps.folder";
    const nodes = [];
    const queue = [
      { driveId: rootFolderId, depth: 0, path: "", parentDriveId: null },
    ];
    const enqueued = new Set([rootFolderId]);

    while (queue.length > 0) {
      const current = queue.shift();

      let children;
      try {
        children = await this.listChildren(current.driveId);
      } catch (err) {
        // Keep the human-readable folder-path context, but preserve the
        // original provider error as `cause` so callers (and the sanitized
        // OAuth diagnostic) can still read response.status / response.data
        // instead of seeing only the wrapper message.
        throw new Error(
          "Failed to list children of " + current.path + ": " + err.message,
          { cause: err }
        );
      }

      for (let i = 0; i < children.length; i++) {
        const child = children[i];
        if (!child || !child.id) continue;

        const isFolder = child.mimeType === FOLDER_MIME;
        const depth = current.depth + 1;
        const path =
          current.path === "" ? child.name : current.path + "/" + child.name;

        nodes.push({
          driveId: child.id,
          parentDriveId: current.driveId,
          name: child.name,
          mimeType: child.mimeType,
          kind: isFolder ? "folder" : "file",
          depth: depth,
          path: path,
          sizeBytes: child.size ? Number(child.size) : null,
          createdTime: child.createdTime ? new Date(child.createdTime) : null,
          modifiedTime: child.modifiedTime
            ? new Date(child.modifiedTime)
            : null,
        });

        if (isFolder && !enqueued.has(child.id)) {
          enqueued.add(child.id);
          queue.push({
            driveId: child.id,
            depth: depth,
            path: path,
            parentDriveId: current.driveId,
          });
        }
      }
    }

    return nodes;
  },
};
