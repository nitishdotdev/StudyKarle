import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import PublicExplorerShell from "../components/public/PublicExplorerShell";
import { publicSearch } from "../api/publicLibraryApi";
export default function PublicSearchPage() {
  const [q, setQ] = useState(""); const [items, setItems] = useState([]); const [busy, setBusy] = useState(false); const navigate = useNavigate();
  function search(e) { e.preventDefault(); setBusy(true); publicSearch(q).then(setItems).finally(() => setBusy(false)); }
  return <PublicExplorerShell><h1 className="font-headline-lg">Search resources</h1><form onSubmit={search} className="mt-5 flex gap-2"><input value={q} onChange={(e) => setQ(e.target.value)} className="min-w-0 flex-1 rounded-lg border p-3" placeholder="Search notes, subjects, or folders" /><button className="rounded-lg bg-primary px-5 text-white">Search</button></form>{busy ? <p className="mt-5">Searching…</p> : <ul className="mt-6 space-y-3">{items.map((item) => <li key={item.nodeId} className="rounded-xl border bg-white p-4"><p className="font-semibold">{item.name}</p><p className="text-sm text-text-secondary">{item.path}</p>{item.kind === "folder" ? <Link className="text-primary underline" to={'/explore/f/' + item.nodeId + '/' + item.slug}>Open folder</Link> : <button className="text-primary underline" onClick={() => navigate('/access/guest?resource=' + encodeURIComponent(item.nodeId))}>Open file</button>}</li>)}</ul>}</PublicExplorerShell>;
}
