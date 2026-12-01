import { dynaura } from "dynaura";
import { createDeduper, sanitiseNotice } from "./notifyDedupe.mjs";

// Single entry point for transient feedback. Call sites pass plain copy or a
// server message; this module decides how it is shown. Form validation and
// persistent payment status stay inline in their components and do not use this.

const DURATION_MS = { success: 4000, info: 4000, error: 6000 };
const FALLBACK = {
  success: "Done.",
  info: "Notice",
  error: "Something went wrong. Please try again.",
};

const deduper = createDeduper();
let loadingCount = 0;

function show(kind, message) {
  const title = sanitiseNotice(message) || FALLBACK[kind];
  // An identical message is suppressed while its toast is on screen (released
  // on dismiss), and the time window is a backstop for rapid repeats.
  const key = kind + ":" + title;
  if (!deduper.shouldShow(key, Date.now())) return null;
  return dynaura[kind]({
    id: key,
    title: title,
    duration: DURATION_MS[kind],
    onDismiss: function () {
      deduper.forget(key);
    },
  });
}

export const notify = {
  success: function (message) {
    return show("success", message);
  },
  error: function (message) {
    return show("error", message);
  },
  info: function (message) {
    return show("info", message);
  },
  // Loading toasts stay until updated or dismissed. They are not deduplicated,
  // because the caller needs the returned id to update the same toast.
  loading: function (message) {
    loadingCount += 1;
    return dynaura.loading({
      id: "loading:" + loadingCount,
      title: sanitiseNotice(message) || "Working",
      duration: null,
    });
  },
  update: function (id, patch) {
    const next = Object.assign({}, patch);
    if (typeof next.title === "string") next.title = sanitiseNotice(next.title);
    dynaura.update(id, next);
  },
  dismiss: function (id) {
    dynaura.dismiss(id);
  },
};
