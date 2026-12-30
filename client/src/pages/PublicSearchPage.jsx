import PrivateListThumbnail from "../components/drive/PrivateListThumbnail";
import React, { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import useAuth from "../hooks/useAuth";
import AppShell from "../components/layout/AppShell";
import Seo from "../components/seo/Seo";
import { publicSearch } from "../api/publicLibraryApi";

export default function PublicSearchPage() {
  const [params, setParams] = useSearchParams();
  const term = (params.get("q") || "").trim();
  const [q, setQ] = useState(term);
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState(null);
  const navigate = useNavigate();
  const { user } = useAuth();

  useEffect(() => { setQ(term); }, [term]);
  useEffect(() => {
    if (!term) {
      setResult(null);
      return;
    }
    const controller = new AbortController();
    publicSearch(term, { signal: controller.signal }).then((items) => {
      if (!controller.signal.aborted) setResult({ term, retry, items, error: "" });
    }).catch((failure) => {
      if (!controller.signal.aborted) setResult({ term, retry, items: [], error: failure.message });
    });
    return () => controller.abort();
  }, [term, retry]);

  const current = result?.term === term && result?.retry === retry ? result : null;
  const busy = Boolean(term && !current);
  const items = current?.items || [];
  const error = current?.error || "";

  function search(e) {
    e.preventDefault();
    const next = q.trim();
    if (next === term) {
      if (error) setRetry((count) => count + 1);
      return;
    }
    // The URL is the source of truth for refresh and Back/Forward.
    const updated = new URLSearchParams(params);
    if (next) updated.set("q", next);
    else updated.delete("q");
    setParams(updated);
  }

  return (
    <AppShell iconScope="search">
      <Seo path="/explore/search" title="Search Academic Resources | StudyKarle"
        description="Search StudyKarle for academic notes, subjects, and folders." noindex omitCanonical />
      <h1 className="font-headline-lg">Search resources</h1>
      <form onSubmit={search} className="mt-5 flex gap-2">
        <input
          type="search"
          aria-label="Search academic resources"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="min-w-0 flex-1 rounded-lg border p-3"
          placeholder="Search notes, subjects, or folders"
        />
        <button disabled={busy && q.trim() === term} className="rounded-lg bg-primary px-5 text-white">Search</button>
      </form>
      {error && <p role="alert" className="mt-5 text-error">{error}</p>}
      {busy ? (
        <p className="mt-5" role="status">Searching…</p>
      ) : current && !error && !items.length ? (
        <p className="mt-5" role="status">No resources found.</p>
      ) : (
        <ul className="mt-6 space-y-3">
          {items.map((item) => (
            <li key={item.nodeId} className="rounded-xl border bg-white p-4">
              {item.kind === "file" && item.mimeType === "application/pdf" && (
                <PrivateListThumbnail approved={item.hasGuestThumbnail === true}
                  nodeId={item.nodeId} modifiedTime={item.modifiedTime}
                  className="float-left mr-3 h-14 w-10 rounded bg-surface-low">
                  <img src="/catalog-thumbnail.svg" alt="" width="320" height="420"
                    loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" />
                </PrivateListThumbnail>
              )}
              <p className="font-semibold">{item.name}</p>
              <p className="text-sm text-text-secondary">{item.path}</p>
              {item.kind === "folder" ? (
                <Link className="text-primary underline" to={"/explore/f/" + item.nodeId + "/" + item.slug}>Open folder</Link>
              ) : (
                <button
                  className="text-primary underline"
                  onClick={() => navigate((user ? "/drive/file/" : "/access/guest?resource=") + encodeURIComponent(item.nodeId))}
                >
                  Open file
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </AppShell>
  );
}
