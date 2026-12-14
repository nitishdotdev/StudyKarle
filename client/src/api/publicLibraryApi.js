import axiosClient, { API_URL } from "./axiosClient";
export const publicRoot = () => axiosClient.get("/public/library", { skipCache: true }).then((r) => r.data.data);
export const publicFolder = (id) => axiosClient.get("/public/library/nodes/" + encodeURIComponent(id), { skipCache: true }).then((r) => r.data.data);
export const publicFile = (id) => axiosClient.get("/public/library/files/" + encodeURIComponent(id), { skipCache: true }).then((r) => r.data.data);
export const publicSearch = (q, { signal } = {}) => axiosClient.get("/public/library/search", { params: { q }, signal, skipCache: true }).then((r) => r.data.data.items || []);
// A public card may show the same raster thumbnail as a student card, never PDF bytes.
export const publicThumbnailUrl = (id) => API_URL + "/public/library/files/" + encodeURIComponent(id) + "/thumbnail";
export const guestCheckout = (payload) => axiosClient.post("/payments/guest/checkout", payload).then((r) => r.data.data);
export const refreshGuestCheckout = (payload) => axiosClient.post("/payments/guest/refresh", payload).then((r) => r.data.data);
export const submitGuestProof = (form) => axiosClient.post("/payments/guest/submit", form, { headers: { "Content-Type": "multipart/form-data" } }).then((r) => r.data.data);
export const submitCommunity = (form) => axiosClient.post("/community-submissions", form, { headers: { "Content-Type": "multipart/form-data" } }).then((r) => r.data.data);
