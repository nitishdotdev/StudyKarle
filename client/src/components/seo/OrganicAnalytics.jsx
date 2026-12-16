import React, { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import useAuth from "../../hooks/useAuth";
import {
  browserDeclinesAnalytics,
  getAnalyticsChoice,
  isConfirmedGuest,
  organicAnalyticsAvailable,
  setAnalyticsChoice,
  syncOrganicAnalytics,
} from "../../utils/organicAnalytics";

export function AnalyticsPreference() {
  const [choice, setChoice] = useState(getAnalyticsChoice);
  const [blocked, setBlocked] = useState(false);
  const { pathname } = useLocation();
  const guest = isConfirmedGuest(useAuth());
  if (!organicAnalyticsAvailable()) return null;

  function select(value) {
    const saved = setAnalyticsChoice(value);
    setBlocked(!saved);
    if (!saved) return;
    setChoice(value);
    syncOrganicAnalytics(pathname, guest);
  }

  return (
    <section className="mt-8 rounded-xl border border-border-subtle bg-white p-5" aria-label="Analytics preference">
      <h2 className="mb-2 font-semibold">Optional analytics</h2>
      <p className="mb-3">Allow Google Analytics cookies to measure visits to selected public pages while signed out? We exclude checkout, accounts, files and searches. Declining won’t affect access.</p>
      {browserDeclinesAnalytics() && <p className="mb-3">Your browser privacy setting keeps analytics off.</p>}
      {blocked && <p role="status">Your choice couldn’t be saved. Analytics are off in this tab.</p>}
      <div className="flex flex-wrap gap-4">
        <button type="button" className="text-primary underline" disabled={browserDeclinesAnalytics()} aria-pressed={!blocked && !browserDeclinesAnalytics() && choice === "allow"} onClick={() => select("allow")}>Allow analytics</button>
        <button type="button" className="text-primary underline" aria-pressed={blocked || browserDeclinesAnalytics() || choice === "decline"} onClick={() => select("decline")}>Decline analytics</button>
      </div>
    </section>
  );
}

export default function OrganicAnalytics() {
  const { pathname, search, hash } = useLocation();
  const guest = isConfirmedGuest(useAuth());
  useEffect(() => {
    if (!organicAnalyticsAvailable()) return undefined;
    const sync = () => syncOrganicAnalytics(pathname, guest);
    sync();
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [pathname, search, hash, guest]);
  return null;
}
