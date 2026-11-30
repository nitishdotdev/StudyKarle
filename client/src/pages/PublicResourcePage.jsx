import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import useAuth from "../hooks/useAuth";
import PublicExplorerShell from "../components/public/PublicExplorerShell";
import Seo from "../components/seo/Seo";
import { publicFile, publicThumbnailUrl } from "../api/publicLibraryApi";
export default function PublicResourcePage() {
  const { nodeId } = useParams(); const [data, setData] = useState(null); const [error, setError] = useState(""); const navigate = useNavigate();
  const { user } = useAuth();
  useEffect(() => {
    let active = true;
    setData(null);
    setError("");
    publicFile(nodeId).then((result) => {
      if (active) setData(result);
    }).catch((failure) => {
      if (active) setError(failure.message);
    });
    return () => { active = false; };
  }, [nodeId]);
  if (error) return <PublicExplorerShell><h1>Resource not found</h1><p>{error}</p></PublicExplorerShell>;
  if (!data) return <PublicExplorerShell><p>Loading resource…</p></PublicExplorerShell>;
  const file = data.node;
  return <PublicExplorerShell>{data.seo && <Seo {...data.seo} />}<nav className="mb-4 text-sm">{data.ancestors.map((a) => <Link className="mr-2 text-primary underline" key={a.nodeId} to={'/explore/f/' + a.nodeId + '/' + a.slug}>{a.name}</Link>)}</nav><article className="grid max-w-3xl gap-8 md:grid-cols-[220px_1fr]"><img className="w-full rounded-xl border bg-surface-low" src={publicThumbnailUrl(file.nodeId)} alt="" /><div><h1 className="font-headline-lg text-text-primary">{file.name}</h1><dl className="mt-5 space-y-2 text-sm"><div><dt className="inline font-semibold">Format: </dt><dd className="inline">{file.mimeType || "File"}</dd></div><div><dt className="inline font-semibold">Academic location: </dt><dd className="inline">{data.ancestors.map((a) => a.name).join(" / ")}</dd></div></dl><button onClick={() => navigate((user ? "/drive/file/" : "/access/guest?resource=") + encodeURIComponent(file.nodeId))} className="mt-6 rounded-lg bg-primary px-5 py-3 text-white">Open File</button></div></article></PublicExplorerShell>;
}
