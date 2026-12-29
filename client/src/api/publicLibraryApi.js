import axiosClient, { API_URL } from "./axiosClient";
export const publicRoot = () => axiosClient.get("/public/library", { skipCache: true }).then((r) => r.data.data);
function catalogResult(endpoint) {
  const boot = window.__studykarlePublicCatalogBoot;
  if (boot?.state === "enhance" && boot.path === window.location.pathname && boot.endpoint === endpoint) {
    // React's first mount can ask twice in one pass. Do not keep this as an
    // API cache or reuse it after navigation/reload, and never store a session.
    queueMicrotask(() => { if (window.__studykarlePublicCatalogBoot === boot) delete window.__studykarlePublicCatalogBoot; });
    return Promise.resolve(boot.data);
  }
  return axiosClient.get(endpoint, { skipCache: true }).then((r) => r.data.data);
}
export const publicFolder = (id) => catalogResult("/public/library/nodes/" + encodeURIComponent(id));
export const publicFile = (id) => catalogResult("/public/library/files/" + encodeURIComponent(id));
export const publicSearch = (q, { signal } = {}) => axiosClient.get("/public/library/search", { params: { q }, signal, skipCache: true }).then((r) => r.data.data.items || []);
// Only server-approved public raster previews or CDN assets get a URL.
export const publicThumbnailUrl = (file) => (file?.hasCdnThumbnail === true || file?.hasGuestThumbnail === true) && file.nodeId
  ? API_URL + "/public/library/files/" + encodeURIComponent(file.nodeId) + "/thumbnail" +
    (typeof file.modifiedTime === "string" ? "?source=" + encodeURIComponent(file.modifiedTime) : "")
  : "/catalog-thumbnail.svg";
// Width-specific same-site redirects recheck the asset receipt and protection.
export function publicThumbnailSrcSet(file, src) {
  const expected = publicThumbnailUrl(file);
  if (file?.hasCdnThumbnail !== true || expected === "/catalog-thumbnail.svg" || src !== expected) return undefined;
  const separator = expected.includes("?") ? "&" : "?";
  return expected + separator + "width=160 160w, " + expected + separator + "width=320 320w";
}
export const guestCheckout = (payload) => axiosClient.post("/payments/guest/checkout", payload).then((r) => r.data.data);
export const refreshGuestCheckout = (payload) => axiosClient.post("/payments/guest/refresh", payload).then((r) => r.data.data);
export const submitGuestProof = (form) => axiosClient.post("/payments/guest/submit", form, { headers: { "Content-Type": "multipart/form-data" } }).then((r) => r.data.data);
export const submitCommunity = (form) => axiosClient.post("/community-submissions", form, { headers: { "Content-Type": "multipart/form-data" } }).then((r) => r.data.data);
