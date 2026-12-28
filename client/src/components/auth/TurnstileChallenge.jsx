import React, { useEffect, useRef, useState } from "react";

const SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY || "";
let scriptPromise;

function loadTurnstile() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.defer = true;
    script.onload = () => window.turnstile ? resolve(window.turnstile) : reject(new Error("Turnstile did not load"));
    script.onerror = () => {
      scriptPromise = null;
      reject(new Error("Turnstile could not load"));
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

export default function TurnstileChallenge({ action, token, onToken, resetKey = 0 }) {
  const containerRef = useRef(null);
  const callbackRef = useRef(onToken);
  const [state, setState] = useState(SITE_KEY ? "loading" : "unavailable");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    callbackRef.current = onToken;
  }, [onToken]);

  useEffect(() => {
    let active = true;
    let widgetId = null;
    if (!SITE_KEY) {
      setState("unavailable");
      callbackRef.current("");
      return undefined;
    }
    setState("loading");
    callbackRef.current("");
    loadTurnstile().then((turnstile) => {
      if (!active || !containerRef.current) return;
      containerRef.current.replaceChildren();
      widgetId = turnstile.render(containerRef.current, {
        sitekey: SITE_KEY,
        action,
        theme: "auto",
        callback: (value) => {
          if (!active) return;
          callbackRef.current(value);
          setState("ready");
        },
        "expired-callback": () => {
          callbackRef.current("");
          setState("expired");
        },
        "error-callback": () => {
          callbackRef.current("");
          setState("unavailable");
          return true;
        },
      });
      setState("checking");
    }).catch(() => {
      scriptPromise = null;
      if (active) setState("unavailable");
    });
    return () => {
      active = false;
      if (widgetId !== null && window.turnstile) window.turnstile.remove(widgetId);
    };
  }, [action, resetKey, attempt]);

  if (!SITE_KEY) return null;
  return (
    <div className="space-y-2" aria-label="Security verification">
      <div ref={containerRef} />
      <p className="text-sm text-text-secondary" aria-live="polite" role="status">
        {!SITE_KEY && "Security verification is not configured yet. Please try again later."}
        {SITE_KEY && state === "loading" && "Loading security check…"}
        {SITE_KEY && state === "checking" && !token && "Complete the security check to continue."}
        {SITE_KEY && state === "ready" && token && "Security check complete."}
        {SITE_KEY && state === "expired" && "The security check expired. Complete it again to retry."}
        {SITE_KEY && state === "unavailable" && "Security check could not load. Check your connection and retry."}
      </p>
      {SITE_KEY && ["expired", "unavailable"].includes(state) && (
        <button
          type="button"
          className="min-h-[44px] rounded-md px-3 text-sm font-semibold text-primary underline"
          onClick={() => setAttempt((value) => value + 1)}
        >
          Retry security check
        </button>
      )}
    </div>
  );
}
