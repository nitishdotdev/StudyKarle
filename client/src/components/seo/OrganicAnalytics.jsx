import React, { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import {
  getAnalyticsChoice,
  organicAnalyticsAvailable,
  setAnalyticsChoice,
  syncOrganicAnalytics,
} from "../../utils/organicAnalytics";

export function AnalyticsPreference() {
  const [choice, setChoice] = useState(getAnalyticsChoice);
  const { pathname } = useLocation();
  if (!organicAnalyticsAvailable()) return null;

  function select(value) {
    if (!setAnalyticsChoice(value)) return;
    setChoice(value);
    syncOrganicAnalytics(pathname);
  }

  return (
    <section className="mt-8 rounded-xl border border-border-subtle bg-white p-5" aria-label="Analytics preference">
      <p className="mb-3">Allow Google Analytics to measure public page visits and guest checkout milestones?</p>
      <div className="flex flex-wrap gap-4">
        <button type="button" className="text-primary underline" aria-pressed={choice === "allow"} onClick={() => select("allow")}>Allow analytics</button>
        <button type="button" className="text-primary underline" aria-pressed={choice === "decline"} onClick={() => select("decline")}>Decline analytics</button>
      </div>
    </section>
  );
}

export default function OrganicAnalytics() {
  const { pathname } = useLocation();
  useEffect(() => {
    if (!organicAnalyticsAvailable()) return undefined;
    const sync = () => syncOrganicAnalytics(pathname);
    sync();
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [pathname]);
  return null;
}
