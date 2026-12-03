import { academicCollections } from "../content/academic-collections.mjs";

const site = "https://www.studykarle.me";
const measurementId = import.meta.env.VITE_GA4_MEASUREMENT_ID;
const consentKey = "studykarle-analytics";
const publicPaths = new Set(["/", "/explore", "/how-it-works", ...academicCollections.map(({ path }) => path)]);
const checkoutPath = "/access/guest";
const checkoutEvents = new Set(["checkout_started", "payment_proof_submitted"]);
let initialized = false;
let lastPage = null;

export function organicAnalyticsAvailable() {
  return window.location.origin === site && /^G-[A-Z0-9]+$/.test(measurementId || "");
}

export function getAnalyticsChoice() {
  try {
    return localStorage.getItem(consentKey);
  } catch {
    return null;
  }
}

export function setAnalyticsChoice(choice) {
  try {
    localStorage.setItem(consentKey, choice);
  } catch {
    return false;
  }
  if (choice !== "allow" && initialized) {
    window["ga-disable-" + measurementId] = true;
    lastPage = null;
  }
  return true;
}

function referrerOrigin() {
  try {
    const referrer = new URL(document.referrer);
    return referrer.origin !== site && /^https?:$/.test(referrer.protocol) ? referrer.origin + "/" : "";
  } catch {
    return "";
  }
}

function send() {
  window.dataLayer.push(arguments);
}

export function syncOrganicAnalytics(path, guest) {
  path = path.replace(/\/+$/, "") || "/";
  if (!organicAnalyticsAvailable()) return;
  const allowed = guest && getAnalyticsChoice() === "allow";
  const publicPage = publicPaths.has(path);
  if (initialized) window["ga-disable-" + measurementId] = !(allowed && (publicPage || path === checkoutPath));
  if (!allowed || !publicPage) {
    lastPage = null;
    return;
  }

  const pageLocation = site + path;
  if (!initialized) {
    initialized = true;
    window.dataLayer = window.dataLayer || [];
    send("js", new Date());
    send("config", measurementId, {
      send_page_view: false,
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
      page_location: pageLocation,
      page_referrer: referrerOrigin(),
      page_title: "StudyKarle " + path,
    });
    const tag = document.createElement("script");
    tag.async = true;
    tag.referrerPolicy = "origin";
    tag.src = "https://www.googletagmanager.com/gtag/js?id=" + measurementId;
    document.head.appendChild(tag);
  }

  if (lastPage === path) return;
  lastPage = path;
  send("event", "page_view", {
    send_to: measurementId,
    page_location: pageLocation,
    page_referrer: referrerOrigin(),
    page_title: "StudyKarle " + path,
  });
}

// Only record an existing, opted-in anonymous visit. The caller supplies no
// checkout data, and the event uses a fixed URL without query parameters.
export function recordGuestCheckout(event) {
  if (!initialized || getAnalyticsChoice() !== "allow" || !checkoutEvents.has(event) ||
      window["ga-disable-" + measurementId] || window.location.pathname !== checkoutPath) return;
  send("event", event, {
    send_to: measurementId,
    page_location: site + checkoutPath,
    page_referrer: "",
    page_title: "StudyKarle access",
  });
}
