export const PAYMENT_SETUP_PATH = "/auth/setup-password";

export function readPaymentSetupLink(window) {
  if (window.location.pathname !== PAYMENT_SETUP_PATH || !window.location.hash) return "";
  const fragment = window.location.hash.slice(1);
  // Remove the fragment before rendering (and before any pageview handling).
  // Keep the capability in memory only; re-open the email on reload.
  window.history.replaceState(window.history.state, "", PAYMENT_SETUP_PATH);
  return /^token=[a-f0-9]{64}$/.test(fragment) ? fragment.slice(6) : "";
}

let currentToken = "";
export function initializePaymentSetupLink(window) {
  currentToken = readPaymentSetupLink(window);
}
export function getPaymentSetupToken() {
  return currentToken;
}
export function clearPaymentSetupToken() {
  currentToken = "";
}
