import React, { useEffect, useState } from "react";

function CopyField({ label, value }) {
  const [feedback, setFeedback] = useState("");
  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(""), 3500);
    return () => clearTimeout(timer);
  }, [feedback]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setFeedback("Copied");
    } catch {
      setFeedback("Select the text and copy it manually.");
    }
  }

  return (
    <div>
      <p className="mb-1 text-body-sm text-text-secondary">{label}</p>
      <div className="flex items-center gap-1 rounded-xl border border-border-subtle bg-background pl-3">
        <strong className="min-w-0 flex-1 select-all text-body-sm [overflow-wrap:anywhere] sm:text-body-md">
          {value}
        </strong>
        <button
          type="button"
          onClick={copy}
          disabled={!value}
          aria-label={`Copy ${label}`}
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-primary hover:bg-primary/5"
        >
          <span aria-hidden="true" className="material-symbols-outlined !text-xl">
            {feedback === "Copied" ? "check" : "content_copy"}
          </span>
        </button>
      </div>
      <span role="status" className="block text-body-sm text-text-secondary">
        {feedback === "Copied" ? <span className="sr-only">{label} copied</span> : feedback}
      </span>
    </div>
  );
}

export default function UpiDetails({ checkout }) {
  const [qrFailed, setQrFailed] = useState(false);
  const showQr = checkout.qrDataUrl && !qrFailed;
  return (
    <section aria-label="UPI payment details" className="rounded-2xl border border-border-subtle p-3 sm:p-4">
      <div className="grid items-center gap-4 sm:grid-cols-[auto_minmax(0,1fr)]">
        {showQr ? (
          <img
            src={checkout.qrDataUrl}
            alt="UPI payment QR code"
            width="280"
            height="280"
            onError={() => setQrFailed(true)}
            className="aspect-square w-56 max-w-full justify-self-center rounded-xl border border-border-subtle bg-white p-2 sm:w-48 xl:w-52"
          />
        ) : checkout.upiUri ? (
          <a href={checkout.upiUri} className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-primary px-3 font-semibold text-primary">
            Open UPI app
          </a>
        ) : null}
        <div className="min-w-0 space-y-3 sm:border-l sm:border-border-subtle sm:pl-4">
          <h3 className="flex items-center gap-2 text-label-md font-semibold">
            <span className="material-symbols-outlined text-primary" aria-hidden="true">account_balance</span>
            Pay using UPI
          </h3>
          <CopyField label="UPI ID" value={checkout.upiId} />
          <CopyField label="Payment note" value={checkout.paymentReference} />
        </div>
      </div>
      <p className="mt-3 text-body-sm text-text-secondary [overflow-wrap:anywhere]">
        Check the payee is <strong>{checkout.payeeName}</strong>. Include the payment note exactly as shown.
      </p>
    </section>
  );
}
