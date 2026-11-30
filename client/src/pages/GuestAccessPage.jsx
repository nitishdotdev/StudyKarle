import React, { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import PublicExplorerShell from "../components/public/PublicExplorerShell";
import { guestCheckout, refreshGuestCheckout, submitGuestProof } from "../api/publicLibraryApi";

function GuestCheckout({ resource }) {
  const quote = useRef(null);
  const [attempt, setAttempt] = useState(0);
  const [checkout, setCheckout] = useState(null);
  const [step, setStep] = useState("pay");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    if (!quote.current) quote.current = guestCheckout({ driveId: resource });
    quote.current.then((data) => {
      if (active) setCheckout(data);
    }).catch((failure) => {
      if (active) setError(failure.message);
    });
    return () => { active = false; };
  }, [resource, attempt]);

  function retry() {
    quote.current = null;
    setError("");
    setAttempt((value) => value + 1);
  }

  // An expired checkout token is refreshed for the same payment reference and the
  // submission is retried once. The reference is kept, so no second payment is needed.
  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      let current = checkout;
      const build = () => {
        const payload = new FormData();
        for (const [key, value] of form.entries()) payload.append(key, value);
        payload.set("paymentReference", current.paymentReference);
        payload.set("checkoutToken", current.checkoutToken);
        payload.set("driveId", resource);
        return payload;
      };
      try {
        await submitGuestProof(build());
      } catch (failure) {
        if (failure.code !== "CHECKOUT_TOKEN_EXPIRED") throw failure;
        current = await refreshGuestCheckout({
          reference: current.paymentReference,
          driveId: resource,
          checkoutToken: current.checkoutToken,
        });
        setCheckout(current);
        await submitGuestProof(build());
      }
      setStep("done");
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  if (!checkout) {
    return error ? (
      <div className="mt-4">
        <p role="alert" className="text-error">{error}</p>
        <button type="button" onClick={retry} className="mt-3 text-primary underline">Retry</button>
      </div>
    ) : <p className="mt-4" role="status">Loading payment details…</p>;
  }

  if (step === "done") {
    return <p className="mt-6 text-text-secondary">Your payment details have been submitted successfully. Our team will review your payment and send your StudyKarle login credentials to the email address you provided after approval.</p>;
  }

  return (
    <>
      <div className="mt-6 space-y-3">
        <p>Pay using the UPI details below. Keep a screenshot of the successful payment for manual review.</p>
        {checkout.qrDataUrl && <img className="max-w-[280px]" src={checkout.qrDataUrl} alt="UPI payment QR code" />}
        <p className="font-semibold">₹{checkout.amountRupees} · {checkout.payeeName}</p>
        <p className="font-mono">{checkout.upiId}</p>
      </div>
      {step === "pay" ? (
        <button type="button" onClick={() => setStep("proof")} className="mt-6 rounded-lg bg-primary px-4 py-2 text-white">I’ve paid</button>
      ) : (
        <form className="mt-6 space-y-4" onSubmit={submit}>
          <label className="block font-semibold">
            Full name
            <input name="name" required minLength={2} maxLength={120} className="mt-1 w-full rounded-lg border p-2" />
          </label>
          <label className="block font-semibold">
            Student email
            <input name="email" type="email" required maxLength={254} className="mt-1 w-full rounded-lg border p-2" />
          </label>
          <label className="block font-semibold">
            UPI transaction reference (optional)
            <input name="utr" maxLength={35} pattern="[A-Za-z0-9]{6,35}" className="mt-1 w-full rounded-lg border p-2 font-mono" />
            <span className="mt-1 block text-body-sm font-normal text-text-muted">Letters and digits only. Helps us match your payment faster.</span>
          </label>
          <label className="block font-semibold">
            Payment screenshot
            <input name="screenshot" required type="file" accept="image/jpeg,image/png,image/webp" className="mt-1 block" />
            <span className="mt-1 block text-body-sm font-normal text-text-muted">The screenshot is supporting evidence for manual review. It is not a verified bank transaction.</span>
          </label>
          {error && <p className="text-error" role="alert">{error}</p>}
          <button disabled={busy} className="rounded-lg bg-primary px-4 py-2 text-white">
            {busy ? "Submitting…" : "Submit payment details"}
          </button>
        </form>
      )}
    </>
  );
}

export default function GuestAccessPage() {
  const [params] = useSearchParams();
  const resource = params.get("resource");
  return (
    <PublicExplorerShell>
      <div className="mx-auto max-w-xl rounded-xl border border-border-subtle bg-white p-6">
        <h1 className="font-headline-lg">Get StudyKarle access</h1>
        {resource ? <GuestCheckout key={resource} resource={resource} /> : (
          <p className="mt-4">
            <Link className="text-primary underline" to="/explore">Select a resource</Link> to start checkout.
          </p>
        )}
      </div>
    </PublicExplorerShell>
  );
}
