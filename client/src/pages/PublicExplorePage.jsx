import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import PublicExplorerShell from "../components/public/PublicExplorerShell";
import Seo from "../components/seo/Seo";
import useAuth from "../hooks/useAuth";
import { publicRoot, publicFolder, publicThumbnailUrl } from "../api/publicLibraryApi";

const RECENT_KEY = "studykarle:public-recent";
function recentlyViewed() { try { return JSON.parse(localStorage.getItem(RECENT_KEY) || "[]"); } catch (_) { return []; } }
function remember(file) { const next = [file].concat(recentlyViewed().filter((x) => x.nodeId !== file.nodeId)).slice(0, 8); try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch (_) { /* Browsing works without storage. */ } return next; }
function FileCard({ file }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  return <article className="overflow-hidden rounded-xl border border-border-subtle bg-white shadow-sm"><button type="button" onClick={() => { remember(file); navigate((user ? "/drive/file/" : "/access/guest?resource=") + encodeURIComponent(file.nodeId)); }} className="block w-full text-left"><div className="aspect-[3/4] bg-surface-low"><img className="h-full w-full object-cover" src={publicThumbnailUrl(file.nodeId)} alt="" onError={(e) => { e.currentTarget.style.display = "none"; }} /></div><div className="p-4"><h2 className="line-clamp-2 font-headline-sm text-text-primary">{file.name}</h2></div></button><Link className="block px-4 pb-4 text-sm text-primary underline" to={'/resource/' + encodeURIComponent(file.nodeId) + '/' + file.slug}>Resource details</Link></article>;
}
export default function PublicExplorePage() {
  const { nodeId } = useParams(); const [params] = useSearchParams(); const [data, setData] = useState(null); const [error, setError] = useState(""); const [recent, setRecent] = useState([]);
  useEffect(() => {
    let active = true;
    setRecent(recentlyViewed());
    setData(null);
    setError("");
    (nodeId ? publicFolder(nodeId) : publicRoot()).then((result) => {
      if (active) setData(result);
    }).catch((failure) => {
      if (active) setError(failure.message);
    });
    return () => { active = false; };
  }, [nodeId]);
  const year = params.get("year");
  const folders = (data?.folders || []).filter((folder) => !year || String(folder.academicYear) === year);
  return <PublicExplorerShell>{data?.seo && <Seo {...data.seo} />}{!nodeId && <Seo path="/explore" title="Browse Academic Resources | StudyKarle" description="Browse engineering notes, previous-year papers, assignments and study materials across all four academic years." />}{error ? <p role="alert">{error}</p> : !data ? <p>Loading resources…</p> : <><nav className="mb-4 text-sm text-text-secondary">{data.ancestors.map((a) => <Link key={a.nodeId} to={'/explore/f/' + a.nodeId + '/' + a.slug} className="mr-2 underline">{a.name}</Link>)}</nav><h1 className="font-headline-lg text-text-primary">{data.node.name}</h1><p className="mb-6 text-text-secondary">Browse academic folders and resources.</p>{!nodeId && !year && recent.length ? <section className="mb-8"><div className="flex items-center justify-between"><h2 className="font-headline-md">Recently Viewed</h2><button className="text-sm text-primary" onClick={() => { localStorage.removeItem(RECENT_KEY); setRecent([]); }}>Clear history</button></div><div className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">{recent.map((f) => <FileCard key={f.nodeId} file={f} />)}</div></section> : null}{folders.length ? <section className="mb-8"><h2 className="mb-4 font-headline-md">Folders</h2><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{folders.map((f) => <Link key={f.nodeId} className="rounded-xl border border-border-subtle bg-white p-5" to={'/explore/f/' + f.nodeId + '/' + f.slug}><span className="material-symbols-outlined text-primary">folder</span><h2 className="mt-3 font-headline-md">{f.name}</h2></Link>)}</div></section> : null}{!year && data.files.length ? <section><h2 className="mb-4 font-headline-md">Files</h2><div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">{data.files.map((f) => <FileCard key={f.nodeId} file={f} />)}</div></section> : null}</>}</PublicExplorerShell>;
}
