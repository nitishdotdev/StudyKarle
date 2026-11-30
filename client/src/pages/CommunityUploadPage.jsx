import React, { useState } from "react";
import { Navigate } from "react-router-dom";
import AppShell from "../components/layout/AppShell";
import PublicExplorerShell from "../components/public/PublicExplorerShell";
import { submitCommunity } from "../api/publicLibraryApi";
import { useToast } from "../context/ToastContext";
import useAuth from "../hooks/useAuth";

export default function CommunityUploadPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const Shell = user?.role === "student" ? AppShell : PublicExplorerShell;

  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const payload = new FormData(form);
    if (String(payload.get("title")).trim().length < 2) {
      toast.error("Enter a notes title with at least two characters.");
      return;
    }
    setBusy(true);
    try {
      await submitCommunity(payload);
      form.reset();
      toast.success("Your notes were submitted for review.");
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  }

  if (user?.must_change_password) return <Navigate replace to="/change-password" />;

  return (
    <Shell>
      <h1 className="font-headline-lg">Community Upload</h1>
      <p className="mb-6 text-text-secondary">Share notes privately for administrator review.</p>
      <form onSubmit={submit} className="max-w-xl space-y-4 rounded-xl border bg-white p-6">
        <label className="block font-semibold">
          Notes title
          <input required name="title" minLength={2} maxLength={255} className="mt-1 w-full rounded-lg border p-2" />
        </label>
        <label className="block font-semibold">
          File
          <input required name="file" className="mt-1 block w-full" type="file" accept="application/pdf,image/jpeg,image/png" />
        </label>
        <p className="text-sm text-text-secondary">PDF, JPEG or PNG. Maximum 20 MB.</p>
        <button disabled={busy} className="rounded-lg bg-primary px-4 py-2 text-white">
          {busy ? "Uploading…" : "Submit for review"}
        </button>
      </form>
    </Shell>
  );
}
