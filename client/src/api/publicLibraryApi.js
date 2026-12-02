import axiosClient from "./axiosClient";
export const publicRoot = () => axiosClient.get("/public/library", { skipCache: true }).then((r) => r.data.data);
export const publicFolder = (id) => axiosClient.get("/public/library/nodes/" + encodeURIComponent(id), { skipCache: true }).then((r) => r.data.data);
export const publicFile = (id) => axiosClient.get("/public/library/files/" + encodeURIComponent(id), { skipCache: true }).then((r) => r.data.data);
export const publicSearch = (q) => axiosClient.get("/public/library/search", { params: { q }, skipCache: true }).then((r) => r.data.data.items || []);
// Guests receive a content-free placeholder, never a protected PDF thumbnail.
// Serve it locally to avoid consuming the public catalog rate limit per card.
export const publicThumbnailUrl = () => "/resource-placeholder.svg";
export const guestCheckout = (payload) => axiosClient.post("/payments/guest/checkout", payload).then((r) => r.data.data);
export const refreshGuestCheckout = (payload) => axiosClient.post("/payments/guest/refresh", payload).then((r) => r.data.data);
export const submitGuestProof = (form) => axiosClient.post("/payments/guest/submit", form, { headers: { "Content-Type": "multipart/form-data" } }).then((r) => r.data.data);
export const submitCommunity = (form) => axiosClient.post("/community-submissions", form, { headers: { "Content-Type": "multipart/form-data" } }).then((r) => r.data.data);
