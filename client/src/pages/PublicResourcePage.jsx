import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import useAuth from "../hooks/useAuth";
import AppShell from "../components/layout/AppShell";
import Seo from "../components/seo/Seo";
import { useInitialCatalog } from "../components/seo/InitialCatalog";
import StudySections from "../components/seo/StudySections";
import { publicFile, publicThumbnailUrl, publicThumbnailSrcSet } from "../api/publicLibraryApi";
import useVisiblePublicThumbnail from "../hooks/useVisiblePublicThumbnail";
export default function PublicResourcePage() {
  const { nodeId } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const { user } = useAuth();
  useEffect(() => {
    let active = true;
    setData(null);
    setError(null);
    publicFile(nodeId).then((result) => {
      if (active) setData(result);
    }).catch((failure) => {
      if (active) setError(failure);
    });
    return () => { active = false; };
  }, [nodeId]);
  const initial = useInitialCatalog(!data, error?.status);
  const deferredPublic = data?.node?.hasGuestThumbnail === true && data.node.hasCdnThumbnail !== true;
  const guest = useVisiblePublicThumbnail(deferredPublic ? publicThumbnailUrl(data.node) : null);
  if (initial) return initial;
  if (error) return <AppShell><Seo path="/resource" noindex omitCanonical /><h1>Resource not found</h1><p>{error.message}</p></AppShell>;
  if (!data) return <AppShell><p>Loading resource…</p></AppShell>;
  const { node: file, seo, ancestors } = data;
  const topics = seo?.fileSummary && (
    <section className="mt-3 space-y-2 text-sm" aria-labelledby="file-topics">
      <h2 id="file-topics" className="text-base font-semibold">What’s inside</h2>
      <ul className="list-disc space-y-1 pl-5">
        {seo.fileSummary.topics.map((topic) => <li key={topic}>{topic}</li>)}
      </ul>
    </section>
  );
  const thumbnail = publicThumbnailUrl(file);
  const srcSet = publicThumbnailSrcSet(file, thumbnail);
  const filePath = (user ? "/drive/file/" : "/access/guest?resource=") + encodeURIComponent(file.nodeId);
  return (
    <AppShell>
      {seo && <Seo {...seo} />}
      <nav aria-label="Academic location" className="mb-4 flex flex-wrap gap-2 text-sm">
        <Link className="text-primary underline" to="/explore">Browse Resources</Link>
        {ancestors.map((folder) => (
          <Link className="text-primary underline" key={folder.nodeId} to={"/explore/f/" + encodeURIComponent(folder.nodeId) + "/" + folder.slug}>
            {folder.name}
          </Link>
        ))}
      </nav>
      <article className="grid max-w-3xl items-start gap-8 md:grid-cols-[220px_minmax(0,1fr)]">
        <div>
          <h1 className="font-headline-lg text-lg font-semibold text-text-primary">{seo?.heading || file.name}</h1>
          {seo?.fileSummary && <p className="mt-4 text-sm">{seo.fileSummary.intro}</p>}
          {!seo?.studySections && topics}
          <dl className="mt-5 text-sm">
            <div><dt className="inline font-semibold">Format: </dt><dd className="inline">{file.mimeType || "File"}</dd></div>
          </dl>
          {seo?.accessNotice && <p className="mt-3 text-sm">{seo.accessNotice}</p>}
          <Link to={filePath} className="mt-6 inline-block rounded-lg bg-primary px-5 py-3 text-white">Open File</Link>
          {seo?.studySections && topics}
        </div>
        <img
          ref={deferredPublic ? guest.ref : undefined}
          className="aspect-[3/4] w-full max-w-[220px] rounded-xl border bg-surface-low object-contain md:order-first"
          sizes={srcSet ? "220px" : undefined}
          srcSet={srcSet}
          src={deferredPublic ? guest.src || "/catalog-thumbnail.svg" : srcSet ? "/catalog-thumbnail.svg" : thumbnail}
          width={220}
          height={293}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={(event) => {
            if (event.currentTarget.hasAttribute("srcset") || !event.currentTarget.src.endsWith("/catalog-thumbnail.svg")) {
              event.currentTarget.removeAttribute("srcset");
              event.currentTarget.removeAttribute("sizes");
              event.currentTarget.src = "/catalog-thumbnail.svg";
            }
          }}
          alt=""
        />
      </article>
      <StudySections sections={seo?.studySections} />
    </AppShell>
  );
}
