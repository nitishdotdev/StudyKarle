import React, { useState } from "react";
import { Link } from "react-router-dom";
import { completePaymentPasswordSetup } from "../api/authApi";
import Button from "../components/common/Button";
import Input from "../components/common/Input";
import { clearPaymentSetupToken, getPaymentSetupToken } from "../utils/paymentSetupLink.mjs";

export default function PaymentPasswordSetupPage() {
  const [token, setToken] = useState(getPaymentSetupToken);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    if (busy || !token) return;
    if (password.length < 8 || !/\d/.test(password) || new TextEncoder().encode(password).length > 72) {
      setError("Use at least 8 characters and a number, up to 72 bytes.");
      return;
    }
    if (password !== confirmation) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await completePaymentPasswordSetup({ token, password, confirmPassword: confirmation });
      clearPaymentSetupToken();
      setToken("");
      setSaved(true);
    } catch (err) {
      // Do not echo arbitrary upstream error bodies from a credential request.
      if (err.status === 400) {
        clearPaymentSetupToken();
        setToken("");
        setError("This setup link is invalid, expired, or already used.");
      } else {
        setError("Couldn’t set your password right now. Try again shortly.");
      }
    } finally {
      setBusy(false);
      setPassword("");
      setConfirmation("");
    }
  }

  return (
    <main className="min-h-screen bg-surface-low px-4 py-12">
      <section aria-labelledby="setup-heading" className="mx-auto max-w-md rounded-xl border border-border-subtle bg-surface p-6 sm:p-8">
        <h1 id="setup-heading" className="mb-3 font-headline-lg text-headline-lg text-text-primary">Set up your StudyKarle password</h1>
        {error && <p role="alert" className="mb-4 text-status-error">{error}</p>}
        {saved ? (
          <>
            <p role="status" className="mb-4 text-text-secondary">Password set. Sign in with your payment email and your new password.</p>
            <Link to="/login" className="font-semibold text-primary underline">Sign in</Link>
          </>
        ) : token ? (
          <form onSubmit={submit} className="space-y-4">
            <p className="text-text-secondary">Choose a password you’ll use to sign in with your payment email. Use at least 8 characters and one number.</p>
            <Input id="setup-password" label="New password" type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
            <Input id="setup-password-confirmation" label="Confirm password" type="password" autoComplete="new-password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} required />
            <Button type="submit" loading={busy}>Set password</Button>
          </form>
        ) : (
          <>
            {!error && <p className="mb-4 text-text-secondary">Open your StudyKarle welcome email to use your setup link.</p>}
            <Link to="/forgot-password" className="font-semibold text-primary underline">Forgot password</Link>
          </>
        )}
      </section>
    </main>
  );
}
