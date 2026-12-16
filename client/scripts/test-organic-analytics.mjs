import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { academicCollections } from "../src/content/academic-collections.mjs";

test("analytics accepts consented guest catalog visits, never checkout events", async (t) => {
  const source = await readFile(new URL("../src/utils/organicAnalytics.js", import.meta.url), "utf8");
  const code = source
    .replace("../content/academic-collections.mjs", new URL("../src/content/academic-collections.mjs", import.meta.url).href)
    .replace("import.meta.env.VITE_GA4_MEASUREMENT_ID", '"G-TEST123"');
  const analytics = await import("data:text/javascript;base64," + Buffer.from(code).toString("base64"));
  const guest = { loading: false, isAuthenticated: false, sessionError: null };
  assert.equal(analytics.isConfirmedGuest(guest), true);
  for (const state of [{}, { ...guest, loading: true }, { ...guest, isAuthenticated: true }, { ...guest, sessionError: "unknown" }]) {
    assert.equal(analytics.isConfirmedGuest(state), false);
  }
  const access = await readFile(new URL("../src/pages/AccessPage.jsx", import.meta.url), "utf8");
  assert.doesNotMatch(access, /organicAnalytics|checkout_started|payment_proof_submitted/);
  const values = new Map();
  const scripts = [];
  const site = "https://www.studykarle.me";
  t.after(() => {
    delete globalThis.localStorage;
    delete globalThis.window;
    delete globalThis.document;
  });
  globalThis.localStorage = { getItem: (key) => values.get(key), setItem: (key, value) => values.set(key, value) };
  globalThis.window = { location: new URL(site + "/access/guest?proof=private-proof") };
  globalThis.document = {
    referrer: "https://www.google.com/search?q=private-query",
    createElement: () => ({}),
    head: { appendChild: (script) => scripts.push(script) },
  };

  analytics.syncOrganicAnalytics("/explore", true);
  assert.equal(scripts.length, 0);
  analytics.setAnalyticsChoice("allow");
  analytics.syncOrganicAnalytics("/access/guest", true);
  analytics.syncOrganicAnalytics("/explore", false);
  assert.equal(scripts.length, 0);
  const collection = academicCollections[0].path;
  window.location = new URL(site + collection);
  analytics.syncOrganicAnalytics(collection, true);
  analytics.syncOrganicAnalytics(collection, true);
  assert.equal(scripts.length, 1);
  assert.equal(scripts[0].referrerPolicy, "origin");
  assert.deepEqual(Array.from(window.dataLayer[0]), ["consent", "default", {
    analytics_storage: "granted", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied",
  }]);
  const config = window.dataLayer.find(([type]) => type === "config")[2];
  assert.equal(config.allow_google_signals, false);
  assert.equal(config.allow_ad_personalization_signals, false);
  assert.equal(config.send_page_view, false);
  assert.equal(config.cookie_domain, "none");
  window.location = new URL(site + "/access/guest?proof=private-proof");
  analytics.syncOrganicAnalytics("/access/guest", true);
  assert.equal(window["ga-disable-G-TEST123"], true);
  analytics.syncOrganicAnalytics("/drive/file/private-file", true);
  analytics.setAnalyticsChoice("decline");
  analytics.syncOrganicAnalytics("/explore", true);

  const events = window.dataLayer.filter(([type]) => type === "event").map((entry) => Array.from(entry));
  assert.deepEqual(events.map(([, name]) => name), ["page_view"]);
  assert.equal(events[0][2].page_location, site + collection);
  assert.equal(events[0][2].page_referrer, "https://www.google.com/");
  assert.equal(window["ga-disable-G-TEST123"], true);
  assert.doesNotMatch(JSON.stringify(events), /private-|proof=|\?q=/);
});

test("production only, explicit opt-in, no tracking on sensitive or parameterized routes", async (t) => {
  const source = await readFile(new URL("../src/utils/organicAnalytics.js", import.meta.url), "utf8");
  const code = source
    .replace("../content/academic-collections.mjs", new URL("../src/content/academic-collections.mjs", import.meta.url).href)
    .replace("import.meta.env.VITE_GA4_MEASUREMENT_ID", '"G-SAFETEST"');
  const analytics = await import("data:text/javascript;base64," + Buffer.from(code).toString("base64"));
  const site = "https://www.studykarle.me";
  const scripts = [];
  let choice = null;
  globalThis.window = { navigator: {}, location: new URL(site) };
  globalThis.document = { referrer: "", createElement: () => ({}), head: { appendChild: s => scripts.push(s) } };
  globalThis.localStorage = { getItem: () => choice, setItem: (_, value) => { choice = value; } };
  t.after(() => { delete globalThis.localStorage; delete globalThis.window; delete globalThis.document; });
  const visit = (url, guest = true) => {
    window.location = new URL(url);
    analytics.syncOrganicAnalytics(window.location.pathname, guest);
  };
  visit(site);
  analytics.setAnalyticsChoice("decline");
  visit(site);
  analytics.setAnalyticsChoice("allow");
  visit("https://example.vercel.app/");
  visit(site, false);
  window.navigator.globalPrivacyControl = true;
  visit(site);
  window.navigator = { doNotTrack: "1" };
  visit(site);
  window.navigator = {};
  for (const path of ["/?token=private-sample", "/explore#private-sample", "/admin", "/access/guest?resource=private-sample",
    "/login", "/dashboard", "/drive/file/private-sample", "/resource/sample/notes", "/explore/search?q=private-sample",
    "/tools/aktu-subject-code-finder"]) {
    visit(site + path);
  }
  assert.equal(scripts.length, 0);
  assert.equal(window.dataLayer, undefined);
  visit(site);
  assert.equal(scripts.length, 1);
  visit(site + "/access/guest?resource=private-sample");
  assert.equal(window["ga-disable-G-SAFETEST"], true);
  visit(site + "/access/guest");
  assert.equal(window["ga-disable-G-SAFETEST"], true);
  visit(site + "/admin");
  assert.equal(window["ga-disable-G-SAFETEST"], true);
  visit(site + "/explore");
  globalThis.localStorage.setItem = () => { throw new Error("Storage blocked"); };
  assert.equal(analytics.setAnalyticsChoice("decline"), false);
  visit(site);
  assert.equal(window["ga-disable-G-SAFETEST"], true);
  const events = window.dataLayer.filter(([type]) => type === "event");
  assert.equal(events.length, 2);
  assert.doesNotMatch(JSON.stringify(window.dataLayer), /purchase|private-sample|token=|resource=|\/admin/);
});
