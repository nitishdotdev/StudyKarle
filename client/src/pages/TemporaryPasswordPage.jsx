import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import Input from "../components/common/Input";
import Button from "../components/common/Button";
import { changePassword } from "../api/userApi";
import useAuth from "../hooks/useAuth";
import { useToast } from "../context/ToastContext";
export default function TemporaryPasswordPage() {
  const [currentPassword, setCurrentPassword] = useState(""); const [newPassword, setNewPassword] = useState(""); const [confirm, setConfirm] = useState(""); const [busy, setBusy] = useState(false); const toast = useToast(); const navigate = useNavigate(); const { refreshUser } = useAuth();
  function submit(e) { e.preventDefault(); if (newPassword !== confirm) return toast.error("Passwords do not match."); setBusy(true); changePassword({ currentPassword, newPassword }).then(() => refreshUser()).then(() => { toast.success("Password changed successfully."); navigate("/dashboard", { replace: true }); }).catch((err) => toast.error(err.message)).finally(() => setBusy(false)); }
  return <main className="mx-auto flex min-h-screen max-w-md items-center px-4"><form onSubmit={submit} className="w-full rounded-xl border bg-white p-6"><h1 className="font-headline-lg">Set a new password</h1><p className="mt-2 text-text-secondary">Your temporary password must be changed before StudyKarle access is available.</p><div className="mt-5 space-y-4"><Input id="temp-current" type="password" label="Temporary password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required /><Input id="temp-new" type="password" label="New password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required /><Input id="temp-confirm" type="password" label="Confirm new password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required /><Button type="submit" loading={busy}>Save new password</Button></div></form></main>;
}
