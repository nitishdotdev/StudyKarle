import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { academicCollections } from "../src/content/academic-collections.mjs";

test("analytics accepts consented guest catalog visits and sends only fixed checkout fields", async (t) => {
  const source = await readFile(new URL("../src/utils/organicAnalytics.js", import.meta.url), "utf8");
  const code = source
    .replace("../content/academic-collections.mjs", new URL("../src/content/academic-collections.mjs", import.meta.url).href)
    .replace("import.meta.env.VITE_GA4_MEASUREMENT_ID", '"G-TEST123"');
  const analytics = await import("data:text/javascript;base64," + Buffer.from(code).toString("base64"));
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
  analytics.recordGuestCheckout("checkout_started");
  analytics.syncOrganicAnalytics("/explore", false);
  assert.equal(scripts.length, 0);
  const collection = academicCollections[0].path;
  analytics.syncOrganicAnalytics(collection, true);
  analytics.syncOrganicAnalytics(collection, true);
  assert.equal(scripts.length, 1);
  analytics.syncOrganicAnalytics("/access/guest", true);
  analytics.recordGuestCheckout("checkout_started");
  analytics.recordGuestCheckout("payment_proof_submitted");
  analytics.syncOrganicAnalytics("/drive/file/private-file", true);
  analytics.recordGuestCheckout("checkout_started");
  analytics.setAnalyticsChoice("decline");
  analytics.syncOrganicAnalytics("/explore", true);

  const events = window.dataLayer.filter(([type]) => type === "event").map((entry) => Array.from(entry));
  assert.deepEqual(events.map(([, name]) => name), ["page_view", "checkout_started", "payment_proof_submitted"]);
  assert.equal(events[0][2].page_location, site + collection);
  assert.equal(events[0][2].page_referrer, "https://www.google.com/");
  assert.equal(events[1][2].page_location, site + "/access/guest");
  assert.equal(window["ga-disable-G-TEST123"], true);
  assert.doesNotMatch(JSON.stringify(events), /private-|proof=|\?q=/);
});
