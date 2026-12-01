import React, { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import useAuth from "../hooks/useAuth";
import AppShell from "../components/layout/AppShell";
import { publicSearch } from "../api/publicLibraryApi";

export default function PublicSearchPage() {
  const [params] = useSearchParams();
  const initial = params.get("q") || "";
  const [q, setQ] = useState(initial);
  const [items, setItems] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const navigate = useNavigate();
  const { user } = useAuth();

  function runSearch(term) {
    setBusy(true);
    setError("");
    publicSearch(term)
      .then(setItems)
      .catch((failure) => {
        setItems([]);
        setError(failure.message);
      })
      .finally(() => setBusy(false));
  }

  useEffect(() => {
    setQ(initial);
    if (initial) runSearch(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial]);

  function search(e) {
    e.preventDefault();
    runSearch(q);
  }

  return (
    <AppShell>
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
        <button disabled={busy} className="rounded-lg bg-primary px-5 text-white">Search</button>
      </form>
      {error && <p role="alert" className="mt-5 text-error">{error}</p>}
      {busy ? (
        <p className="mt-5">Searching…</p>
      ) : (
        <ul className="mt-6 space-y-3">
          {items.map((item) => (
            <li key={item.nodeId} className="rounded-xl border bg-white p-4">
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
