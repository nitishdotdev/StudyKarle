import axiosClient from "./axiosClient";

function turnstileConfig(token) {
  return { headers: token ? { "cf-turnstile-response": token } : {} };
}

export function requestOtp(payload, token) {
  return axiosClient.post("/auth/request-otp", payload, turnstileConfig(token)).then(function (res) {
    return res.data.data;
  });
}

export function verifyOtp(payload) {
  return axiosClient.post("/auth/verify-otp", payload).then(function (res) {
    return res.data.data;
  });
}

export function resendOtp(payload, token) {
  return axiosClient.post("/auth/resend-otp", payload, turnstileConfig(token)).then(function (res) {
    return res.data.data;
  });
}

export function login(payload, token) {
  return axiosClient.post("/auth/login", payload, turnstileConfig(token)).then(function (res) {
    return res.data.data;
  });
}

export function logout() {
  return axiosClient.post("/auth/logout").then(function (res) {
    return res.data.data;
  });
}

let inFlightCurrentUser = null;

export function fetchCurrentUser() {
  if (inFlightCurrentUser) {
    return inFlightCurrentUser;
  }
  inFlightCurrentUser = axiosClient
    .get("/auth/me")
    .then(function (res) {
      return res.data.data;
    })
    .finally(function () {
      inFlightCurrentUser = null;
    });
  return inFlightCurrentUser;
}

export function requestPasswordReset(payload, token) {
  return axiosClient.post("/auth/forgot-password", payload, turnstileConfig(token)).then(function (res) {
    return res.data.data;
  });
}

export function resendPasswordReset(payload, token) {
  return axiosClient
    .post("/auth/forgot-password/resend", payload, turnstileConfig(token))
    .then(function (res) {
      return res.data.data;
    });
}

export function verifyPasswordResetOtp(payload) {
  return axiosClient
    .post("/auth/forgot-password/verify", payload)
    .then(function (res) {
      return res.data.data;
    });
}

export function completePaymentPasswordSetup(payload) {
  return axiosClient.post("/auth/setup-password", payload).then((res) => res.data.data);
}

export function resetPassword(payload) {
  return axiosClient.post("/auth/reset-password", payload).then(function (res) {
    return res.data.data;
  });
}

export function completeGoogleLogin(payload) {
  return axiosClient.post("/auth/google/complete", payload).then(function (res) {
    return res.data.data;
  });
}

// Google account linking (existing email/password or password-less account).
// The ticket is opaque and single-use; the linked email/destination stay
// server-side and are fetched by ticket. The ticket is delivered in the URL
// fragment (never as a query string) and posted in the JSON body.
export function googleLinkInfo(payload) {
  return axiosClient.post("/auth/google/link/info", payload).then(function (res) {
    return res.data.data;
  });
}

export function googleLinkVerify(payload) {
  return axiosClient.post("/auth/google/link/verify", payload).then(function (res) {
    return res.data.data;
  });
}

export function googleLinkRecoveryRequest(payload) {
  return axiosClient
    .post("/auth/google/link/recovery/request", payload)
    .then(function (res) {
      return res.data.data;
    });
}

export function googleLinkRecoveryVerify(payload) {
  return axiosClient
    .post("/auth/google/link/recovery/verify", payload)
    .then(function (res) {
      return res.data.data;
    });
}
