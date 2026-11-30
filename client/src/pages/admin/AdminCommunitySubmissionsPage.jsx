import React, { useEffect, useState } from "react";
import AppShell from "../../components/layout/AppShell";
import axiosClient, { API_URL } from "../../api/axiosClient";
import { useToast } from "../../context/ToastContext";
export default function AdminCommunitySubmissionsPage() {
  const [items, setItems] = useState([]); const toast = useToast();
  const load = () => axiosClient.get("/admin/community-submissions", { skipCache: true }).then((r) => setItems(r.data.data.submissions || [])).catch((e) => toast.error(e.message));
  useEffect(load, []);
  function update(id, status) { axiosClient.patch("/admin/community-submissions/" + id, { status }).then(load).catch((e) => toast.error(e.message)); }
  return <AppShell><h1 className="font-headline-lg">Community Submissions</h1><div className="mt-6 overflow-x-auto rounded-xl border bg-white"><table className="w-full text-left text-sm"><thead><tr><th className="p-3">Title</th><th className="p-3">Submitter</th><th className="p-3">File</th><th className="p-3">Status</th><th className="p-3">Actions</th></tr></thead><tbody>{items.map((x) => <tr key={x.id} className="border-t"><td className="p-3">{x.title}</td><td className="p-3">{x.student_email || "Guest"}</td><td className="p-3">{x.original_filename}</td><td className="p-3">{x.status}</td><td className="p-3 space-x-2"><a className="text-primary underline" href={API_URL + "/admin/community-submissions/" + x.id + "/download"}>Download</a><button className="text-primary underline" onClick={() => update(x.id, "reviewed")}>Review</button><button className="text-primary underline" onClick={() => update(x.id, "approved")}>Approve</button><button className="text-error underline" onClick={() => update(x.id, "rejected")}>Reject</button></td></tr>)}</tbody></table></div></AppShell>;
}
