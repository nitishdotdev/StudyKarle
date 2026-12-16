import React, { useLayoutEffect } from "react";
import { useLocation } from "react-router-dom";

// Evaluated before createRoot replaces the first document. Keep only the
// original server-rendered public element. Never reparse HTML, serialize a
// student session or make API access a prerequisite for reading the catalog.
const root = document.getElementById("root");
const initialPath = root?.dataset.catalogPath;
const initialKey = window.history.state?.key || "default";
let content = initialPath === window.location.pathname && /^\/(?:explore\/f|resource)\//.test(initialPath)
  ? root.querySelector(":scope > .catalog-fallback") : null;

function mount(host) {
  if (host && content) host.replaceChildren(content);
}

// A real denial, removal or invalid request must win over the snapshot.
// Only the first document can use it, not later client-side navigation.
export function useInitialCatalog(pending, status) {
  const { pathname, key } = useLocation();
  const transient = status == null || status === 0 || status === 408 || status === 429 || status >= 500;
  const keep = pending && transient && pathname === initialPath && key === initialKey;
  useLayoutEffect(() => {
    if (!keep) content = null;
  }, [keep]);
  return keep && content ? <div ref={mount} /> : null;
}

export function CatalogStartup({ children }) {
  return useInitialCatalog(true) || children;
}
