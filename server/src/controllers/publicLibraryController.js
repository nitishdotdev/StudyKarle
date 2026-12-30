const asyncHandler = require("../middleware/asyncHandler");
const ApiResponse = require("../utils/ApiResponse");
const library = require("../services/publicLibraryService");
const { publicPage, resolvePublicId, lookup } = require("../services/resourceSeoService");
const thumbnailService = require("../services/thumbnailService");
const { PLACEHOLDER_SVG } = thumbnailService;
const nodeModel = require("../models/driveNodeModel");
const { rasterMime } = require("../services/guestPdfThumbnail");
const { assertReadable } = require("../services/academicReviewHold");
const { createPublicMetadataCache } = require("../services/publicMetadataCache");
const { publicThumbnailUrl } = require("../services/publicThumbnailDelivery");
const env = require("../config/env");
const { guestPdfThumbnail } = require("../services/guestPdfThumbnail");
const { ownerThumbnailEligible, ownerThumbnail } = require("../services/ownerGuestThumbnail");

const cache = createPublicMetadataCache();
async function catalogPage(kind, id) {
  const storageId = await resolvePublicId(id);
  assertReadable(storageId);
  return cache(kind + ":uuid:" + id, () => publicPage(kind, id), false);
}

module.exports = {
  root: asyncHandler(async function (req, res) { res.set("Cache-Control", "no-store"); return ApiResponse.ok(res, await cache("root:uuid", async () => library.projectCatalog(await library.root()))); }),
  folder: asyncHandler(async function (req, res) {
    res.set("Cache-Control", "no-store");
    return ApiResponse.ok(res, await catalogPage("folder", req.params.nodeId));
  }),
  file: asyncHandler(async function (req, res) {
    res.set("Cache-Control", "no-store");
    return ApiResponse.ok(res, await catalogPage("file", req.params.nodeId));
  }),
  search: asyncHandler(async function (req, res) {
    res.set("Cache-Control", "no-store");
    return ApiResponse.ok(res, await library.projectCatalog({ items: await library.search(req.query.q) }));
  }),
  thumbnail: asyncHandler(async function (req, res) {
    res.set("Cache-Control", "no-store");
    // Reuse the public SEO lookup to reject nodes outside the configured library.
    const id = await resolvePublicId(req.params.nodeId);
    assertReadable(id);
    const { node, parent, ancestors } = await cache("thumbnail:" + id, () => lookup("file", id), false);
    assertReadable(id);
    res.set("X-Content-Type-Options", "nosniff");
    res.set("Content-Disposition", "inline");
    res.set("Referrer-Policy", "no-referrer");
    const width = req.query.width === "160" ? 160
      : req.query.width === undefined || req.query.width === "320" ? 320 : null;
    const sourceMatches = req.query.source === undefined ||
      (!!node.modifiedTime && req.query.source === new Date(node.modifiedTime).toJSON());
    const cdn = sourceMatches && node.hasCdnThumbnail && publicThumbnailUrl({
      ...node,
      parentNodeId: parent?.nodeId || env.google.driveFolderId,
      ancestors: [...ancestors, ...(parent ? [parent] : [])],
    }, width);
    if (cdn) return res.redirect(302, cdn);
    // Catalog-wide sharing is opt-in. Recheck membership and the current row
    // rather than trusting cached SEO metadata, then call the same ordinary
    // thumbnail service as signed-in users. Never call private derivatives.
    if (process.env.PUBLIC_SHARED_PDF_THUMBNAILS_ENABLED === "true" && node.mimeType === "application/pdf") {
      const current = await nodeModel.findFileById(id);
      const inLibrary = await nodeModel.libraryRows(env.google.driveFolderId).where("drive_id", id).first();
      if (!current || !inLibrary) throw require("../utils/ApiError").notFound("Resource not found");
      const version = current.modified_time && new Date(current.modified_time).toJSON();
      if (width && sourceMatches && version &&
          (req.query.source === undefined || req.query.source === version) &&
          thumbnailService.sharedPublicPdfEligible(current)) {
        const image = await thumbnailService.getThumbnail(current, width, { publicOnly: true });
        assertReadable(id);
        const currentAfter = await nodeModel.findFileById(id);
        const stillListed = await nodeModel.libraryRows(env.google.driveFolderId).where("drive_id", id).first();
        const mime = rasterMime(image?.bytes);
        if (stillListed && currentAfter && currentAfter.parent_drive_id === current.parent_drive_id &&
            new Date(currentAfter.modified_time).toJSON() === version && image?.versioned === true && mime && mime === image.mimeType) {
          return res.type(mime).end(image.bytes);
        }
      }
      return res.type("image/svg+xml").end(PLACEHOLDER_SVG);
    }
    // The owner-attested page-one lane uses only an explicitly enrolled,
    // current opaque resource and one bounded isolated raster operation.
    if (sourceMatches && width && ownerThumbnailEligible(req.params.nodeId, node.ownerGuestThumbnailKey)) {
      let deferred = false;
      const image = await ownerThumbnail(req.params.nodeId, { ...node, parentNodeId: parent?.nodeId || env.google.driveFolderId }, {
        onDeferred: () => { deferred = true; },
        onMiss: reason => res.set("X-Studykarle-Thumbnail-Miss", reason),
      });
      assertReadable(id);
      if (image) return res.type("image/webp").end(image.bytes);
      if (deferred) {
        res.set("Retry-After", "15");
        res.set("X-Studykarle-Thumbnail-Deferred", "1");
        return res.status(429).type("image/svg+xml").end(PLACEHOLDER_SVG);
      }
      return res.type("image/svg+xml").end(PLACEHOLDER_SVG);
    }
    // Public thumbnails are image-only; no authenticated preview/download route
    // or private thumbnail storage is used. Catalog and hold checks precede all reads.
    if (sourceMatches && width && node.hasGuestThumbnail === true) {
      const image = await guestPdfThumbnail(id, {
        ...node,
        parentNodeId: parent?.nodeId || env.google.driveFolderId,
        ancestors: [...ancestors, ...(parent ? [parent] : [])],
      });
      assertReadable(id);
      if (image) return res.type(image.mimeType).end(image.bytes);
    }
    // An independent generic illustration, not a Drive image or document page.
    return res.type("image/svg+xml").end(PLACEHOLDER_SVG);
  }),
};
