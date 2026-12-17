const { createHash } = require("node:crypto");
const { CLOUDINARY_ORIGIN } = require("./publicThumbnailDelivery");

const variants = Object.freeze([
  Object.freeze({ width: 160, bytes: 3720, sha: "a99d7e826be929e83f1c97271a543952236c709b395eb2c42ab338ce1344f755" }),
  Object.freeze({ width: 320, bytes: 11912, sha: "e4018294e72839f42088ac54400093be26d4cbd6b380c7b3426e155734085b6c" }),
]);

// These two hashes identify the approved, public-safe derivatives of one
// first-party worksheet. No academic catalog IDs or permissions are involved.
function createThumbnailReader(env = process.env, request = globalThis.fetch) {
  const cloud = env.WORKSHEET_THUMBNAIL_CLOUD_NAME || "";
  const versions = new Map(variants.map(({ width }) => [width, env["WORKSHEET_THUMBNAIL_VERSION_" + width] || ""]));
  const active = env.WORKSHEET_THUMBNAIL_CDN_ENABLED === "true" &&
    /^[a-z0-9][a-z0-9-]{1,62}$/.test(cloud) &&
    [...versions.values()].every((version) => /^v[1-9][0-9]{0,14}$/.test(version));
  const entries = new Map(); // At most two entries and 15,632 bytes in memory.

  async function download({ width, bytes, sha }) {
    const url = CLOUDINARY_ORIGIN + "/" + cloud + "/image/upload/" + versions.get(width) +
      "/studykarle/public-thumbnails/" + sha + "-" + width + ".webp";
    const signal = AbortSignal.timeout(2500);
    let body;
    try {
      // No incoming request headers, cookies, IP, or referrer are forwarded.
      const response = await request(url, { signal, redirect: "error" });
      body = response.body;
      if (!response.ok || !body || response.headers.get("content-type") !== "image/webp") return null;
      const chunks = [];
      let size = 0;
      for await (const chunk of body) {
        size += chunk.byteLength;
        if (size > bytes) return null;
        chunks.push(chunk);
      }
      const image = Buffer.concat(chunks, size);
      return size === bytes && createHash("sha256").update(image).digest("hex") === sha ? image : null;
    } catch {
      return null;
    } finally {
      if (body && !body.locked) await body.cancel().catch(() => {});
    }
  }

  async function read(width) {
    const variant = variants.find((entry) => entry.width === width);
    if (!active || !variant) return null;
    const current = entries.get(width);
    if (current?.pending) return current.pending;
    if (current?.expires > Date.now()) return current.image;
    const pending = download(variant).then((image) => {
      entries.set(width, { image, expires: image ? Infinity : Date.now() + 60_000 });
      return image;
    });
    entries.set(width, { pending });
    return pending;
  }

  read.peek = (width) => entries.get(width)?.image || null;
  read.warm = (width) => { void read(width); };
  return read;
}

module.exports = { createThumbnailReader, variants };
