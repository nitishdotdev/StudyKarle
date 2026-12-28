// Set defaults before CORS, parsing, rate limits and authentication so errors
// and redirects are covered too. Routes may still opt into private browser
// caching (e.g. PDF range responses) without authorizing shared CDN storage.
module.exports = function apiCachePolicy(req, res, next) {
  res.set("Cache-Control", "private, no-store");
  res.set("CDN-Cache-Control", "no-store");
  res.set("Cloudflare-CDN-Cache-Control", "no-store");
  next();
};
