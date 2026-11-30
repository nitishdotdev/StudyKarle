import React, { useState } from "react";
import AppShell from "../components/layout/AppShell";
import { submitCommunity } from "../api/publicLibraryApi";
import { useToast } from "../context/ToastContext";
export default function CommunityUploadPage() {
  const toast = useToast(); const [title, setTitle] = useState(""); const [file, setFile] = useState(null); const [busy, setBusy] = useState(false);
  function submit(e) { e.preventDefault(); if (!file) return; const form = new FormData(); form.append("title", title); form.append("file", file); setBusy(true); submitCommunity(form).then(() => { setTitle(""); setFile(null); e.target.reset(); toast.success("Your notes were submitted for review."); }).catch((err) => toast.error(err.message)).finally(() => setBusy(false)); }
  return <AppShell><h1 className="font-headline-lg">Community Upload</h1><p className="mb-6 text-text-secondary">Share notes for review. Administrators decide where approved materials belong.</p><form onSubmit={submit} className="max-w-xl space-y-4 rounded-xl border bg-white p-6"><label className="block font-semibold">Notes title<input required className="mt-1 w-full rounded-lg border p-2" value={title} onChange={(e) => setTitle(e.target.value)} /></label><label className="block font-semibold">File<input required className="mt-1 block" type="file" accept="application/pdf,image/jpeg,image/png" onChange={(e) => setFile(e.target.files && e.target.files[0])} /></label><button disabled={busy} className="rounded-lg bg-primary px-4 py-2 text-white">{busy ? "Uploading…" : "Submit for review"}</button></form></AppShell>;
}
