import React, { useEffect, useRef, useState } from "react";
import { paymentAccessPath } from "../utils/paymentRedirect";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import AppShell from "../components/layout/AppShell";
import Button from "../components/common/Button";
import Input from "../components/common/Input";
import Spinner from "../components/common/Spinner";
import ErrorState from "../components/common/ErrorState";
import SlowLoadNotice from "../components/common/SlowLoadNotice";
import RefreshErrorBanner from "../components/common/RefreshErrorBanner";
import FaqAccordion from "../components/payments/FaqAccordion";
import PaymentSupportFooter from "../components/payments/PaymentSupportFooter";
import { useToast } from "../context/ToastContext";
import useAuth from "../hooks/useAuth";
import {
  fetchPaymentOffer,
  previewCheckout,
  startCheckout,
  submitPaymentProof,
} from "../api/paymentApi";
import { firstInvalidField, focusField, guestCheckoutEmailTypo, validateGuestCheckoutEmail, validatePaymentProof } from "../utils/formValidation";
import { guestCheckout, refreshGuestCheckout, submitGuestProof } from "../api/publicLibraryApi";

const OFFER_FAQ = [
  {
    question: "How does it work?",
    answer:
      "Pay by UPI and submit your screenshot. Use your own email so we can match your payment to your StudyKarle account.",
  },
  {
    question: "How long does access last?",
    answer: "Access is for the current semester.",
  },
  {
    question: "Is this a subscription?",
    answer:
      "No. It's a one-time UPI payment. Nothing renews or charges automatically — next semester you decide whether to buy again.",
  },
  {
    question: "When will my account be activated?",
    answer: "Access starts after an administrator verifies your payment and approves your proof.",
  },
  {
    question: "Can I use it on more than one device?",
    answer:
      "Yes. You can keep up to two devices registered to your account and switch between them whenever needed.",
  },
  {
    question: "What happens when new resources are added?",
    answer: "New material in the resource library appears in your account automatically during the semester.",
  },
  {
    question: "I paid but closed the page",
    answer: "Don't pay again. Recover your payment with the SK code from your UPI payment's note.",
  },
];

const TROUBLESHOOT_FAQ = [
  {
    question: "Still processing?",
    answer: "Don't pay again. Wait for your UPI app to confirm, then complete setup.",
  },
  {
    question: "Failed and no money left your account?",
    answer: "Only retry if your UPI app confirms failure and your bank shows no debit.",
  },
  {
    question: "Money deducted but it shows failed, or you paid twice?",
    answer: "Don't pay again. Keep the transaction details and contact support before retrying.",
  },
  {
    question: "Paid from someone else's UPI?",
    answer: "That's fine.",
  },
];

// Guests have no offer endpoint. Mirror the fixed paymentConfig price until checkout.
const GUEST_PRICE_RUPEES = 9;

function semesterEnd(value) {
  const date = value && new Date(value);
  return date && Number.isFinite(date.getTime())
    ? date.toLocaleDateString("en-IN", { dateStyle: "long", timeZone: "Asia/Kolkata" })
    : "the configured semester end date";
}

function statusCopy(reason, status, price) {
  if (status === "pending" || reason === "PAYMENT_PENDING") {
    return "Payment verification is in progress. You will get access to protected files across all four years after an administrator approves your screenshot.";
  }
  if (status === "rejected" || reason === "PAYMENT_REJECTED") {
    return "This payment was not approved. You can submit a clearer screenshot or a UTR and we will review it again.";
  }
  if (status === "revoked" || reason === "PAYMENT_REVOKED") {
    return "An administrator removed your semester access. Contact support if you think this is a mistake.";
  }
  if (status === "expired" || reason === "PAYMENT_EXPIRED") {
    return `Your previous semester access has ended. Pay ${price} again for the current semester.`;
  }
  return `Pay ${price} once for access to protected study materials this semester.`;
}

function Card({ children, className }) {
  return (
    <div
      className={
        "rounded-2xl border border-border-subtle bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] " +
        (className || "")
      }
    >
      {children}
    </div>
  );
}

function PaymentDisclosure({ price, expanded = false }) {
  return (
    <section aria-label="Important information" className="text-body-sm">
      <p className="mt-3 leading-relaxed text-text-secondary">
        {"For educational and reference purposes only. View-only access; original PDF downloads and direct Google Drive access are not included. Rights in third-party materials remain with their respective rights holders."}
      </p>
      <details open={expanded || undefined}>
        <summary className="min-h-[44px] cursor-pointer py-3 font-semibold text-primary">
          Viewing rights, educational use and content removal
        </summary>
        <div className="mb-4 space-y-3">
          <div>
            <h3 className="font-semibold text-text-primary">View-only access</h3>
            <p className="mt-1 text-body-sm leading-relaxed text-text-secondary">
              Your {price} payment provides online viewing access to protected educational materials for the applicable access period. Downloading original PDFs and direct Google Drive access are not included.
            </p>
          </div>
          <div>
            <h3 className="font-semibold text-text-primary">Educational purpose</h3>
            <p className="mt-1 text-body-sm leading-relaxed text-text-secondary">
              StudyKarle provides academic resources for educational and reference purposes only. Rights in third-party materials remain with their respective rights holders. StudyKarle does not claim ownership of third-party materials or guarantee their accuracy, completeness or official endorsement.
            </p>
          </div>
          <div>
            <h3 className="font-semibold text-text-primary">Content removal and support</h3>
            <p className="mt-1 text-body-sm leading-relaxed text-text-secondary">
              If you are a rights holder or have concerns regarding any educational material available on StudyKarle, please contact us through our official Contact &amp; Support page. We will review legitimate concerns and take appropriate action.
            </p>
            <Link to="/contact" className="mt-2 inline-flex min-h-[44px] items-center font-semibold text-primary underline">
              Contact &amp; Support
            </Link>
          </div>
        </div>
      </details>
    </section>
  );
}

export default function AccessPage() {
  const { isAdmin, isAuthenticated } = useAuth();
  // One payment page serves both audiences. Guests (no session) pay for the
  // resource they selected and add their name and email; signed-in students
  // use their account. Layout, copy and controls are identical.
  const isGuest = !isAuthenticated;
  const toast = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const reason = params.get("reason");
  const resource = params.get("resource");
  const returnPath = "/dashboard";
  const libraryPath = isGuest ? "/explore" : "/dashboard";

  const [offer, setOffer] = useState(null);
  const [checkout, setCheckout] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState("");
  const [copyFeedback, setCopyFeedback] = useState("");
  const [qrFailed, setQrFailed] = useState(false);
  const [guestName, setGuestName] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [utr, setUtr] = useState("");
  const [file, setFile] = useState(null);
  const [proofErrors, setProofErrors] = useState({});
  const [stage, setStage] = useState("offer");
  const stageHeading = useRef(null);

  useEffect(() => {
    if (stageHeading.current) {
      stageHeading.current.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
  }, [stage, loading]);

  useEffect(
    function () {
      if (isAdmin) {
        navigate(returnPath, { replace: true });
      }
    },
    [isAdmin, navigate, returnPath]
  );

  function applyCheckout(data) {
    setCheckout(data);
    if (data.alreadyActive) {
      navigate(returnPath, { replace: true });
      return;
    }
    if (data.submitted) {
      setStage("submitted");
      return;
    }
    setStage(data.persisted ? "proof" : "pay");
  }

  function load() {
    if (isGuest) {
      // Guests have no account offer to fetch. The offer stays on screen until
      // they choose a protected resource to pay for.
      setOffer({ available: true });
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    fetchPaymentOffer()
      .then(function (data) {
        setOffer(data);
        if (data.hasAccess) {
          navigate(returnPath, { replace: true });
          return;
        }
        if (data.status === "pending") {
          return previewCheckout().then(applyCheckout);
        }
        if (data.status === "rejected" || data.status === "expired") {
          setStage("offer");
        }
      })
      .catch(function (err) {
        setError(err.message);
      })
      .finally(function () {
        setLoading(false);
      });
  }

  useEffect(
    function () {
      load();
    },
    []
  );

  function handleStartPay() {
    if (busy) return;
    setQrFailed(false);
    setBusy(true);
    const request = isGuest
      ? guestCheckout({ driveId: resource }).then(function (data) {
          setCheckout(data);
          setStage("pay");
        })
      : previewCheckout().then(applyCheckout);
    request
      .catch(function (err) {
        toast.error(err.message);
      })
      .finally(function () {
        setBusy(false);
      });
  }

  // Guests pay first and then send name, email and proof together. Students
  // persist the payment reference on their account before uploading proof.
  function handleContinueFromPay() {
    if (isGuest) {
      setStage("proof");
      return;
    }
    handleCompleteSetup();
  }

  function handleCompleteSetup() {
    if (busy) return;
    setBusy(true);
    startCheckout(checkout && checkout.paymentReference)
      .then(function (data) {
        if (data.alreadyActive) {
          navigate(returnPath, { replace: true });
          return;
        }
        setCheckout(data);
        setStage(data.submitted ? "submitted" : "proof");
        navigate(paymentAccessPath("PAYMENT_PENDING"), { replace: true });
      })
      .catch(function (err) {
        toast.error(err.message);
      })
      .finally(function () {
        setBusy(false);
      });
  }

  async function copyText(value, label) {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      setCopyFeedback(label + " copied");
    } catch {
      setCopied("");
      setCopyFeedback("Select the text and copy it manually.");
    }
  }

  // An expired checkout token is refreshed for the same payment reference and the
  // submission is retried once. The reference is kept, so no second payment is needed.
  function submitGuest() {
    setBusy(true);
    let current = checkout;
    const build = function () {
      const form = new FormData();
      form.append("name", guestName.trim());
      form.append("email", guestEmail.trim());
      form.append("utr", utr.trim());
      form.append("screenshot", file);
      form.append("paymentReference", current.paymentReference);
      form.append("checkoutToken", current.checkoutToken);
      form.append("driveId", current.resourceId || resource);
      return form;
    };
    submitGuestProof(build())
      .catch(function (failure) {
        if (failure.code !== "CHECKOUT_TOKEN_EXPIRED") throw failure;
        return refreshGuestCheckout({
          reference: current.paymentReference,
          driveId: current.resourceId || resource,
          checkoutToken: current.checkoutToken,
        }).then(function (refreshed) {
          current = refreshed;
          setCheckout(refreshed);
          return submitGuestProof(build());
        });
      })
      .then(function () {
        setStage("submitted");
      })
      .catch(function (err) {
        if (err.code === "CHECKOUT_ALREADY_SUBMITTED") {
          setStage("already-submitted");
          return;
        }
        toast.error(err.message);
      })
      .finally(function () {
        setBusy(false);
      });
  }

  function handleSubmit(event) {
    event.preventDefault();
    if (busy) return;
    const next = validatePaymentProof({ file: file });
    if (isGuest) {
      const nameOk = guestName.trim().length >= 2 && guestName.trim().length <= 120;
      if (!nameOk) next.name = "Enter your full name";
      const emailError = validateGuestCheckoutEmail(guestEmail);
      if (emailError) next.email = emailError;
    }
    setProofErrors(next);
    if (Object.keys(next).length) {
      focusField(firstInvalidField(next) === "screenshot" ? "screenshot" : firstInvalidField(next));
      return;
    }
    if (isGuest) {
      submitGuest();
      return;
    }
    const form = new FormData();
    form.append("screenshot", file);
    if (utr.trim()) form.append("utr", utr.trim());
    setBusy(true);
    submitPaymentProof(form)
      .then(function (data) {
        setStage("submitted");
        setCheckout(function (current) {
          return Object.assign({}, current || {}, {
            paymentReference: data.paymentReference,
            status: data.status,
            submitted: true,
            persisted: true,
          });
        });
      })
      .catch(function (err) {
        toast.error(err.message);
      })
      .finally(function () {
        setBusy(false);
      });
  }

  if (loading && !offer) {
    return (
      <AppShell>
        <SlowLoadNotice active={loading} onRetry={load} />
        <div className="flex justify-center py-20">
          <Spinner label="Loading access details" />
        </div>
      </AppShell>
    );
  }

  if (error && !offer) {
    return (
      <AppShell>
        <ErrorState message={error} onRetry={load} />
      </AppShell>
    );
  }

  const price = `₹${offer?.amountRupees ?? GUEST_PRICE_RUPEES}`;
  const available = offer ? offer.available : true;
  const checkoutPrice = checkout && `₹${checkout.amountRupees}`;
  const persisted = !!(checkout && checkout.persisted);

  return (
    <AppShell>
      {error && offer ? (
        <RefreshErrorBanner message="Couldn't refresh access details." onRetry={load} />
      ) : null}
      <div className="mx-auto max-w-5xl [overflow-wrap:anywhere]">
        <span role="status" className="sr-only">
          {busy && (stage === "offer" ? "Preparing payment" : stage === "pay" ? "Preparing upload" : "Submitting proof")}
        </span>
        {stage === "offer" ? (
          <>
            <div className="grid gap-4 sm:gap-6 lg:grid-cols-[1.38fr_1fr]">
              <Card className="flex min-w-0 flex-col items-start p-4 sm:p-6 xl:p-7">
                <p className="rounded-lg bg-primary/5 px-3 py-1.5 text-label-sm font-semibold uppercase tracking-widest text-primary">
                  Semester access
                </p>
                <h1 className="mt-4 text-headline-lg font-bold text-text-primary sm:text-headline-xl">
                  Get StudyKarle access
                </h1>
                <p className="mt-3 text-body-md text-text-secondary sm:text-body-lg">
                  {statusCopy(reason, offer?.status, price)}
                </p>
                <div className="mt-6 flex w-full flex-1 items-center gap-3 rounded-2xl border border-border-subtle bg-primary/[0.04] p-4 sm:gap-5 sm:p-6">
                  <span className="text-headline-xl sm:text-5xl">{price}</span>
                  <div className="border-l border-border-subtle pl-3 text-body-sm sm:pl-5 sm:text-body-md">
                    <strong>One-time payment</strong>
                    <p className="mt-1 text-text-secondary">For the current semester</p>
                  </div>
                  <span aria-hidden="true" className="material-symbols-outlined ml-auto !hidden !text-4xl text-primary sm:!block">
                    description
                  </span>
                </div>
                <p className="mt-5 text-body-sm text-text-secondary">
                  An administrator reviews each payment. Uploading a screenshot does not automatically unlock access.
                </p>
                <PaymentDisclosure price={price} />
                {!available ? (
                  <p
                    className="mt-6 rounded-lg bg-error-container px-4 py-3 text-body-sm text-error"
                    role="alert"
                  >
                    {offer.unavailableReason || "Checkout is temporarily unavailable."}
                  </p>
                ) : isGuest && !resource ? (
                  <Link to="/explore" className="mt-4 flex min-h-[48px] w-full items-center justify-center rounded-lg bg-primary px-3 text-center text-label-md font-semibold text-white hover:bg-primary-container">
                    Browse resources to pay
                  </Link>
                ) : (
                  <Button className="mt-1 !px-2 sm:!px-6" fullWidth size="lg" onClick={handleStartPay} loading={busy}>
                    Continue to payment · {price}
                    {!busy && <span aria-hidden="true">→</span>}
                  </Button>
                )}
                <span role="status" className="sr-only">{busy ? "Preparing payment" : ""}</span>
              </Card>
              <aside aria-label="Access details" className="grid gap-4 sm:gap-6">
                <Card className="p-4 sm:p-6">
                  <h2 className="font-headline-md text-headline-md text-text-primary">
                    What is included
                  </h2>
                  <ul className="mt-3 space-y-2 text-body-md text-text-secondary">
                    {[
                      "Protected notes and PDFs across all four academic years",
                      "Question papers and worksheets",
                      "One payment covers every eligible protected file",
                      `Access until ${semesterEnd(offer?.accessEndsAt)}`,
                      "Browse the catalogue before you pay",
                    ].map(function (item) {
                      return (
                        <li key={item} className="flex gap-3">
                          <span
                            className="material-symbols-outlined mt-0.5 text-status-success text-[20px]"
                            aria-hidden="true"
                          >
                            check_circle
                          </span>
                          <span>{item}</span>
                        </li>
                      );
                    })}
                  </ul>
                </Card>
                <Card className="p-4 sm:p-6">
                  <h2 className="font-headline-md text-headline-md text-text-primary">
                    Honest preview policy
                  </h2>
                  <p className="mt-3 text-body-sm leading-relaxed text-text-secondary">
                    Approved students can open PDFs in the StudyKarle viewer, including text
                    selection and copying where supported. Downloading original PDFs and direct
                    Google Drive access are not included.
                  </p>
                  <Link
                    to={libraryPath}
                    className="mt-2 inline-flex min-h-[44px] items-center text-primary font-semibold"
                  >
                    Browse the library <span aria-hidden="true" className="ml-2">→</span>
                  </Link>
                </Card>
              </aside>
            </div>
            <div className="mt-4 sm:mt-6">
              <FaqAccordion title="Questions" items={OFFER_FAQ} />
            </div>
          </>
        ) : null}

        {stage === "pay" && checkout ? (
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-10">
            <section className="min-w-0 lg:col-span-7">
              <Card className="p-4 sm:p-8">
                <p className="text-label-sm font-semibold uppercase tracking-[0.14em] text-primary">
                  {persisted ? "Checkout saved" : "Pay with UPI"}
                  {checkout.paymentReference ? " · " + checkout.paymentReference : ""}
                </p>
                <h1 ref={stageHeading} tabIndex={-1} className="mt-3 font-headline-xl text-headline-xl text-text-primary">
                  Pay ₹{checkout.amountRupees}
                </h1>
                <p className="mt-3 text-body-md leading-relaxed text-text-secondary">
                  Pay, then tap I have paid — complete setup.
                </p>
                <PaymentDisclosure price={checkoutPrice} expanded />
                <div className="mt-8 flex flex-col items-start gap-8 sm:flex-row">
                  {checkout.qrDataUrl && !qrFailed ? (
                    <img
                      src={checkout.qrDataUrl}
                      alt="UPI payment QR code"
                      width="280"
                      height="280"
                      onError={() => setQrFailed(true)}
                      className="aspect-square w-56 max-w-full rounded-xl border border-border-subtle bg-white p-2"
                    />
                  ) : (
                    <a
                      href={checkout.upiUri}
                      className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-primary px-5 py-3 font-semibold text-white"
                    >
                      Open UPI app
                    </a>
                  )}
                  <div className="min-w-0 space-y-4">
                    <p className="text-label-sm uppercase tracking-wide text-text-muted">
                      Pay using UPI ID
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <code className="break-all text-body-md text-text-primary">
                        {checkout.upiId}
                      </code>
                      <Button
                        variant="secondary"
                        size="sm"
                        aria-label="Copy UPI ID"
                        onClick={function () {
                          copyText(checkout.upiId, "UPI ID");
                        }}
                      >
                        {copied === "UPI ID" ? "Copied" : "Copy"}
                      </Button>
                    </div>
                    <p className="text-body-sm leading-relaxed text-text-secondary">
                      Amount <strong>₹{checkout.amountFormatted || checkout.amountRupees}</strong>
                    </p>
                    <p className="text-body-sm leading-relaxed text-text-secondary">
                      Payment note{" "}
                      <strong className="text-primary">{checkout.paymentReference}</strong>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="ml-2"
                        aria-label="Copy Payment note"
                        onClick={function () {
                          copyText(checkout.paymentReference, "Payment note");
                        }}
                      >
                        Copy note
                      </Button>
                    </p>
                    <span role="status" className="block text-body-sm text-text-secondary">{copyFeedback}</span>
                    <p className="text-body-sm leading-relaxed text-text-muted">
                      Add this code as the payment note. Payee shows as {checkout.payeeName}.
                    </p>
                  </div>
                </div>
                <Button
                  className="mt-8 w-full sm:w-auto"
                  size="lg"
                  loading={busy}
                  onClick={handleContinueFromPay}
                >
                  I have paid — complete setup
                </Button>
              </Card>
            </section>
            <aside className="space-y-6 lg:col-span-5">
              <Card className="p-6 sm:p-7">
                <h2 className="font-headline-md text-headline-md text-text-primary">
                  Before you pay
                </h2>
                <p className="mt-3 text-body-md leading-relaxed text-text-secondary">
                  Take a screenshot of the successful payment — you will need it to verify
                  your access. Verification is manual and does not happen automatically.
                </p>
              </Card>
              <FaqAccordion title="Payment problems?" items={TROUBLESHOOT_FAQ} />
            </aside>
          </div>
        ) : null}

        {stage === "proof" && checkout ? (
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-10">
            <section className="min-w-0 max-w-xl lg:col-span-7 lg:max-w-none">
              <Card className="p-4 sm:p-8">
                <h1 ref={stageHeading} tabIndex={-1} className="font-headline-lg text-headline-lg text-text-primary">
                  Upload payment proof
                </h1>
                <p className="mt-3 text-body-md leading-relaxed text-text-secondary">
                  Reference <strong>{checkout.paymentReference}</strong>. JPEG, PNG, or WEBP up to
                  5MB.
                </p>
                <form className="mt-8 space-y-5" onSubmit={handleSubmit}>
                  {isGuest ? (
                    <>
                      <Input
                        id="name"
                        label="Full name"
                        required
                        autoComplete="name"
                        maxLength={120}
                        value={guestName}
                        error={proofErrors.name}
                        onChange={function (event) {
                          setGuestName(event.target.value);
                          if (proofErrors.name) setProofErrors({});
                        }}
                      />
                      <Input
                        id="email"
                        type="email"
                        label="Student email"
                        required
                        autoComplete="email"
                        maxLength={254}
                        value={guestEmail}
                        error={proofErrors.email || guestCheckoutEmailTypo(guestEmail)}
                        onChange={function (event) {
                          setGuestEmail(event.target.value);
                          if (proofErrors.email) setProofErrors({});
                        }}
                      />
                      <p className="-mt-2 text-body-sm leading-relaxed text-text-secondary">
                        Use an email you can open. Double-check its spelling before submitting your screenshot.
                      </p>
                    </>
                  ) : null}
                  <div>
                    <label
                      htmlFor="screenshot"
                      className="mb-2 block font-label-md text-label-md text-text-primary"
                    >
                      Payment screenshot
                    </label>
                    <input
                      id="screenshot"
                      name="screenshot"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={function (event) {
                        setFile(
                          event.target.files && event.target.files[0] ? event.target.files[0] : null
                        );
                        if (proofErrors.screenshot) {
                          setProofErrors({});
                        }
                      }}
                      aria-invalid={proofErrors.screenshot ? "true" : undefined}
                      aria-describedby={proofErrors.screenshot ? "screenshot-error" : undefined}
                      className="block min-h-[44px] w-full text-body-sm file:mr-3 file:min-h-[44px] file:rounded-lg file:border-0 file:bg-primary/5 file:px-3 file:font-semibold file:text-primary"
                    />
                    {proofErrors.screenshot ? (
                      <p id="screenshot-error" className="mt-1.5 text-body-sm text-error" role="alert">
                        {proofErrors.screenshot}
                      </p>
                    ) : null}
                  </div>
                  <Input
                    id="utr"
                    label="UTR / transaction reference (optional)"
                    value={utr}
                    onChange={function (event) {
                      setUtr(event.target.value);
                    }}
                    placeholder="12-digit UTR"
                    className="[&_input]:placeholder:text-text-secondary"
                  />
                  <Button type="submit" loading={busy} fullWidth>
                    Submit for verification
                  </Button>
                </form>
              </Card>
            </section>
            <aside className="space-y-6 lg:col-span-5">
              <Card className="p-6 sm:p-7">
                <h2 className="font-headline-md text-headline-md text-text-primary">
                  After you submit
                </h2>
                <p className="mt-3 text-body-md leading-relaxed text-text-secondary">
                  An administrator will check your screenshot. Keep your reference and do not pay again while approval is pending.
                </p>
              </Card>
              <FaqAccordion title="Payment problems?" items={TROUBLESHOOT_FAQ} />
            </aside>
          </div>
        ) : null}

        {stage === "already-submitted" && checkout ? (
          <section className="mx-auto max-w-xl" aria-live="polite">
            <Card className="p-4 sm:p-8">
              <h1 ref={stageHeading} tabIndex={-1} className="font-headline-lg text-headline-lg text-text-primary">Proof already received</h1>
              <p className="mt-3 text-body-md leading-relaxed text-text-secondary">
                Do not pay again. If you need help, contact support with reference <strong>{checkout.paymentReference}</strong>.
              </p>
              <div className="mt-6 flex flex-wrap gap-4">
                <Link to="/contact" className="inline-flex min-h-[44px] items-center font-semibold text-primary underline">Contact support</Link>
                <Link to={libraryPath} className="inline-flex min-h-[44px] items-center font-semibold text-primary underline">Back to library</Link>
              </div>
            </Card>
          </section>
        ) : null}

        {stage === "submitted" && checkout ? (
          <section className="mx-auto max-w-xl">
            <Card className="p-4 sm:p-8">
              <p className="text-label-sm font-semibold uppercase tracking-wide text-primary">
                Verification in progress
              </p>
              <h1 ref={stageHeading} tabIndex={-1} className="mt-3 font-headline-lg text-headline-lg text-text-primary">
                We have your payment proof
              </h1>
              <p className="mt-3 text-body-md leading-relaxed text-text-secondary">
                Reference <strong>{checkout.paymentReference}</strong>. Status: pending.
                Materials stay locked until an administrator approves this request.
              </p>
              {isGuest ? (
                <p className="mt-3 text-body-md leading-relaxed text-text-secondary">
                  Your StudyKarle login will be sent to <strong>{guestEmail.trim()}</strong> after
                  approval.
                </p>
              ) : (
                <button
                  type="button"
                  onClick={load}
                  className="mt-4 min-h-[44px] rounded-lg border px-4 py-2 font-semibold text-primary"
                >
                  Check access status
                </button>
              )}
              <Link to={libraryPath} className="mt-6 inline-flex min-h-[44px] items-center rounded-lg border border-border-subtle px-5 font-semibold">
                Back to library
              </Link>
            </Card>
          </section>
        ) : null}

        <PaymentSupportFooter showContact={stage !== "offer"} />
      </div>
    </AppShell>
  );
}
