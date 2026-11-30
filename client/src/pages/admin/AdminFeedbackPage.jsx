import React, { useEffect, useState } from "react";
import AppShell from "../../components/layout/AppShell";
import axiosClient from "../../api/axiosClient";
import { useToast } from "../../context/ToastContext";
export default function AdminFeedbackPage() {
  const [items, setItems] = useState([]); const toast = useToast(); const load = () => axiosClient.get("/admin/feedback", { skipCache: true }).then((r) => setItems(r.data.data.feedback || [])).catch((e) => toast.error(e.message)); useEffect(load, []);
  function update(id, status) { axiosClient.patch("/admin/feedback/" + id, { status }).then(load).catch((e) => toast.error(e.message)); }
  return <AppShell><h1 className="font-headline-lg">Student Feedback</h1><div className="mt-6 space-y-4">{items.map((x) => <article key={x.id} className="rounded-xl border bg-white p-5"><p className="font-semibold">{x.category} · {x.name} ({x.email})</p><p className="mt-2 whitespace-pre-wrap">{x.message}</p><p className="mt-2 text-sm text-text-secondary">Status: {x.status}</p><div className="mt-3 space-x-3"><button className="text-primary underline" onClick={() => update(x.id, "reviewed")}>Mark reviewed</button><button className="text-primary underline" onClick={() => update(x.id, "resolved")}>Resolve</button></div></article>)}</div></AppShell>;
}
