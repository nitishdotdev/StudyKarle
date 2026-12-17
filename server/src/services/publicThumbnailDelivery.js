"use strict";

// No Drive-derived files go here. Add an entry only after documenting that the
// image is independently created, intentionally public and safe to copy.
const publicAssets = Object.freeze(Object.create(null));

function cloudinaryUrl(manifest, nodeId, cloudName) {
  if (!Object.hasOwn(manifest, nodeId) || !/^[a-z0-9_-]{1,50}$/.test(cloudName || "")) return null;
  const asset = manifest[nodeId];
  if (!asset || !/^v[1-9][0-9]{0,15}$/.test(asset.version) ||
      !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(asset.name)) return null;
  return "https://res.cloudinary.com/" + cloudName + "/image/upload/c_limit,w_320,h_420,q_75,f_webp/" +
    asset.version + "/studykarle/public-thumbnails/" + asset.name + ".webp";
}

function publicThumbnailUrl(nodeId) {
  return process.env.PUBLIC_THUMBNAIL_CDN_ENABLED === "true"
    ? cloudinaryUrl(publicAssets, nodeId, process.env.PUBLIC_THUMBNAIL_CLOUD_NAME)
    : null;
}

module.exports = { cloudinaryUrl, publicThumbnailUrl };
