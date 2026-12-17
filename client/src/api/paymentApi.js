import axiosClient, { API_URL } from "./axiosClient";

export function fetchPaymentOffer() {
  return axiosClient.get("/payments/offer", { skipCache: true }).then(function (res) {
    return res.data.data;
  });
}

export function fetchPaymentAccess() {
  return axiosClient.get("/payments/access", { skipCache: true }).then(function (res) {
    return res.data.data;
  });
}

export function previewCheckout() {
  return axiosClient.get("/payments/checkout", { skipCache: true }).then(function (res) {
    return res.data.data;
  });
}

export function startCheckout(paymentReference) {
  const body = {};
  if (paymentReference) body.paymentReference = paymentReference;
  return axiosClient.post("/payments/checkout", body).then(function (res) {
    return res.data.data;
  });
}

export function submitPaymentProof(formData) {
  return axiosClient
    .post("/payments/submit", formData, {
      headers: { "Content-Type": "multipart/form-data" },
    })
    .then(function (res) {
      return res.data.data;
    });
}

export function fetchMyPayments() {
  return axiosClient.get("/payments/me", { skipCache: true }).then(function (res) {
    return res.data.data;
  });
}

export function getDriveThumbnailUrl(nodeId) {
  return API_URL + "/drive/files/" + encodeURIComponent(nodeId) + "/thumbnail";
}

export function fetchAdminPayments(params) {
  return axiosClient
    .get("/admin/payments", { params: params || {}, skipCache: true })
    .then(function (res) {
      return res.data.data;
    });
}

export function fetchAdminPayment(id) {
  return axiosClient.get("/admin/payments/" + id, { skipCache: true }).then(function (res) {
    return res.data.data;
  });
}

export function getAdminPaymentScreenshotUrl(id) {
  return API_URL + "/admin/payments/" + encodeURIComponent(id) + "/screenshot";
}

export function approveAdminPayment(id, bankReference, bankCreditConfirmed) {
  return axiosClient.post("/admin/payments/" + id + "/approve", { bankReference, bankCreditConfirmed }).then(function (res) {
    return res.data.data;
  });
}

export function rejectAdminPayment(id, note) {
  return axiosClient
    .post("/admin/payments/" + id + "/reject", { note: note || "" })
    .then(function (res) {
      return res.data.data;
    });
}

export function retryAdminPaymentWelcome(id) {
  return axiosClient.post("/admin/payments/" + encodeURIComponent(id) + "/welcome-email/retry", {}).then((res) => res.data.data);
}

export function markAdminCredentialsSent(id) {
  return axiosClient.post("/admin/payments/" + id + "/credentials-sent", {}).then(function (res) { return res.data.data; });
}

export function isPaymentRequiredStatus(status) {
  return status === 402;
}

export function fetchAdminSemesterAccess(params) {
  return axiosClient.get("/admin/semester-access", { params, skipCache: true }).then((res) => res.data.data);
}

export function setAdminSemesterAccessRevoked(id, revoked) {
  return axiosClient.patch("/admin/semester-access/" + encodeURIComponent(id), { revoked })
    .then((res) => res.data.data);
}

export function reissueAdminCredentials(id) {
  return axiosClient.post("/admin/payments/" + encodeURIComponent(id) + "/reissue-credentials", {})
    .then((response) => response.data.data);
}
