// Run from the repo root with: node --test client/scripts/notify-dedupe.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {
  createDeduper,
  sanitiseNotice,
  DEDUPE_WINDOW_MS,
  MAX_NOTICE_LENGTH,
} from "../src/utils/notifyDedupe.mjs";

test("suppresses an identical key shown again inside the window", () => {
  const d = createDeduper({ windowMs: 1000 });
  assert.equal(d.shouldShow("success:Saved", 0), true);
  assert.equal(d.shouldShow("success:Saved", 999), false);
});

test("allows the same key again once the window has passed", () => {
  const d = createDeduper({ windowMs: 1000 });
  assert.equal(d.shouldShow("error:Failed", 0), true);
  assert.equal(d.shouldShow("error:Failed", 1000), true);
});

test("treats different kinds or texts as distinct", () => {
  const d = createDeduper({ windowMs: 1000 });
  assert.equal(d.shouldShow("success:Saved", 0), true);
  assert.equal(d.shouldShow("error:Saved", 0), true);
  assert.equal(d.shouldShow("success:Saved again", 0), true);
});

test("a suppressed repeat does not extend the window", () => {
  const d = createDeduper({ windowMs: 1000 });
  assert.equal(d.shouldShow("info:Hi", 0), true);
  assert.equal(d.shouldShow("info:Hi", 500), false);
  assert.equal(d.shouldShow("info:Hi", 1000), true);
});

test("prunes expired keys so the map does not grow without bound", () => {
  const d = createDeduper({ windowMs: 1000 });
  d.shouldShow("a", 0);
  d.shouldShow("b", 0);
  assert.equal(d.size(), 2);
  d.shouldShow("c", 5000);
  assert.equal(d.size(), 1);
});

test("uses the default window when none is given", () => {
  const d = createDeduper();
  assert.equal(d.shouldShow("k", 0), true);
  assert.equal(d.shouldShow("k", DEDUPE_WINDOW_MS - 1), false);
  assert.equal(d.shouldShow("k", DEDUPE_WINDOW_MS), true);
});

test("reset clears suppression", () => {
  const d = createDeduper({ windowMs: 1000 });
  d.shouldShow("k", 0);
  d.reset();
  assert.equal(d.shouldShow("k", 1), true);
});

test("sanitiseNotice leaves ordinary copy unchanged", () => {
  assert.equal(sanitiseNotice("Welcome back!"), "Welcome back!");
  assert.equal(
    sanitiseNotice("Remaining attempts: 3"),
    "Remaining attempts: 3"
  );
  assert.equal(
    sanitiseNotice("You're offline"),
    "You're offline"
  );
});

test("sanitiseNotice redacts six-digit OTP codes", () => {
  assert.equal(
    sanitiseNotice("Code 123456 is invalid"),
    "Code [redacted] is invalid"
  );
});

test("sanitiseNotice redacts payment references", () => {
  assert.equal(
    sanitiseNotice("Payment SK-0A1B2C3D4E5F6A7B not found"),
    "Payment [redacted] not found"
  );
});

test("sanitiseNotice redacts reset tokens and JWT-like values", () => {
  const token = "a".repeat(40);
  assert.equal(sanitiseNotice("Token " + token), "Token [redacted]");
  assert.equal(
    sanitiseNotice("Session eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abcdefghijk"),
    "Session [redacted]"
  );
});

test("sanitiseNotice collapses whitespace and reads Error objects", () => {
  assert.equal(sanitiseNotice("  two\n\nlines  "), "two lines");
  assert.equal(sanitiseNotice(new Error("Boom")), "Boom");
});

test("sanitiseNotice returns an empty string for missing input", () => {
  assert.equal(sanitiseNotice(null), "");
  assert.equal(sanitiseNotice(undefined), "");
});

test("sanitiseNotice truncates long copy", () => {
  const out = sanitiseNotice("x ".repeat(500));
  assert.ok(out.length <= MAX_NOTICE_LENGTH);
  assert.ok(out.endsWith("…"));
});

test("forget releases a key so an identical message can show again", () => {
  const d = createDeduper({ windowMs: 60000 });
  assert.equal(d.shouldShow("error:Oops", 0), true);
  assert.equal(d.shouldShow("error:Oops", 10), false);
  d.forget("error:Oops");
  assert.equal(d.shouldShow("error:Oops", 20), true);
});
