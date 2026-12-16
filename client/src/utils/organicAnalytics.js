import { academicCollections } from "../content/academic-collections.mjs";

const site = "https://www.studykarle.me";
const measurementId = import.meta.env.VITE_GA4_MEASUREMENT_ID;
const consentKey = "studykarle-analytics";
const publicPaths = new Set(["/", "/explore", "/how-it-works", ...academicCollections.map(({ path }) => path)]);
let initialized = false;
let lastPage = null;
let storageBlocked = false;

export function browserDeclinesAnalytics() {
  return window.navigator?.globalPrivacyControl === true || window.navigator?.doNotTrack === "1";
}

function disable() {
  if (initialized) window["ga-disable-" + measurementId] = true;
  lastPage = null;
}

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
  if (choice !== "allow" && choice !== "decline") return false;
  if (choice === "decline") disable();
  try {
    localStorage.setItem(consentKey, choice);
    storageBlocked = false;
    return true;
  } catch {
    // A denied storage write must not leave an earlier opt-in active in this tab.
    storageBlocked = true;
    disable();
    return false;
  }
}

function consented() {
  return !storageBlocked && !browserDeclinesAnalytics() && getAnalyticsChoice() === "allow";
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

export function isConfirmedGuest({ loading, isAuthenticated, sessionError }) {
  return loading === false && isAuthenticated === false && sessionError === null;
}

export function syncOrganicAnalytics(path, guest) {
  path = path.replace(/\/+$/, "") || "/";
  if (!organicAnalyticsAvailable()) return;
  const { pathname, search, hash } = window.location;
  const allowed = guest && consented() && (pathname.replace(/\/+$/, "") || "/") === path;
  // Never initialize the tag with an arbitrary URL, search query or fragment.
  const publicPage = publicPaths.has(path) && !search && !hash;
  if (initialized) window["ga-disable-" + measurementId] = !(allowed && publicPage);
  if (!allowed || !publicPage) {
    lastPage = null;
    return;
  }

  const pageLocation = site + path;
  if (!initialized) {
    initialized = true;
    window.dataLayer = window.dataLayer || [];
    // Basic consent mode: nothing, including the library, loads before opt-in.
    send("consent", "default", {
      analytics_storage: "granted",
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
    });
    send("js", new Date());
    send("config", measurementId, {
      send_page_view: false,
      cookie_domain: "none",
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
