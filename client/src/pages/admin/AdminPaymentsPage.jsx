import { Link, useSearchParams } from "react-router-dom";
import SemesterAccessPanel from "./SemesterAccessPanel";
import Input from "../../components/common/Input";
import useDebounce from "../../hooks/useDebounce";
import useFetch from "../../hooks/useFetch";
import React, { useState } from "react";
import AppShell from "../../components/layout/AppShell";
import Button from "../../components/common/Button";
import Badge from "../../components/common/Badge";
import Skeleton from "../../components/common/Skeleton";
import ErrorState from "../../components/common/ErrorState";
import EmptyState from "../../components/common/EmptyState";
import Modal from "../../components/common/Modal";
import { formatDateTime } from "../../utils/formatDate";
import { useToast } from "../../context/ToastContext";
import {
  fetchAdminPayments,
  approveAdminPayment,
  rejectAdminPayment,
  markAdminCredentialsSent,
  reissueAdminCredentials,
  retryAdminPaymentWelcome,
} from "../../api/paymentApi";
import useAuthenticatedImage from "../../hooks/useAuthenticatedImage";

function statusVariant(status) {
  if (status === "approved") return "success";
  if (status === "rejected") return "danger";
  return "primary";
}

function AdminPaymentScreenshot({ paymentId }) {
  const { src, failed } = useAuthenticatedImage(
    paymentId ? "/admin/payments/" + encodeURIComponent(paymentId) + "/screenshot" : null
  );
  if (failed) {
    return <p className="text-body-sm text-text-muted">Screenshot could not be loaded.</p>;
  }
  if (!src) {
    return <p className="text-body-sm text-text-muted">Loading screenshot...</p>;
  }
  return (
    <img
      src={src}
      alt="Payment screenshot"
      className="w-full rounded-lg border border-border-subtle"
    />
  );
}

// Segmented control: active view is filled, so it reads differently from ordinary text links.
function payViewClass(active) {
  return (
    "rounded-full border px-4 py-1.5 font-label-md text-label-md no-underline transition-colors " +
    (active
      ? "border-primary bg-primary text-white"
      : "border-border-subtle bg-white text-text-secondary hover:bg-surface-low")
  );
}

export default function AdminPaymentsPage() {
  const [params] = useSearchParams();
  const access = params.get("view") === "access";
  return (
    <AppShell>
      <nav aria-label="Payments and access" className="mb-5 flex flex-wrap gap-2">
        <Link to="/admin/payments" aria-current={access ? undefined : "page"} className={payViewClass(!access)}>Payment requests</Link>
        <Link to="/admin/payments?view=access" aria-current={access ? "page" : undefined} className={payViewClass(access)}>Semester access records</Link>
      </nav>
      {access ? <SemesterAccessPanel /> : <PaymentRequests />}
    </AppShell>
  );
}

function PaymentRequests() {
  const toast = useToast();
  const [status, setStatus] = useState("pending");
  const [email, setEmail] = useState("");
  const search = useDebounce(email.trim(), 350);
  const { data, loading, error, reload: load } = useFetch(
    () => fetchAdminPayments({ status: status || undefined, email: search }),
    [status, search]
  );
  const [selected, setSelected] = useState(null);
  const [note, setNote] = useState("");
  const [bankReference, setBankReference] = useState("");
  const [bankCreditConfirmed, setBankCreditConfirmed] = useState(false);
  const canApprove = !!selected?.hasScreenshot && bankCreditConfirmed && /^[A-Z0-9]{6,35}$/i.test(bankReference.trim());
  const [busy, setBusy] = useState(false);
  const [temporaryPassword, setTemporaryPassword] = useState("");

  function handleApprove() {
    if (!selected || !canApprove || busy) return;
    setBusy(true);
    approveAdminPayment(selected.id, bankReference.trim(), bankCreditConfirmed)
      .then(function (result) {
        toast.success("Payment approved");
        if (result.temporaryPassword) {
          setTemporaryPassword(result.temporaryPassword);
        } else if (result.welcomeEmail) {
          setSelected({ ...selected, status: "approved", welcomeEmail: result.welcomeEmail });
        } else {
          setSelected(null);
        }
        load();
      })
      .catch(function (err) {
        toast.error(err.message);
      })
      .finally(function () {
        setBusy(false);
      });
  }

  function handleReject() {
    if (!selected) return;
    setBusy(true);
    rejectAdminPayment(selected.id, note)
      .then(function () {
        toast.success("Payment rejected");
        setSelected(null);
        setNote("");
        load();
      })
      .catch(function (err) {
        toast.error(err.message);
      })
      .finally(function () {
        setBusy(false);
      });
  }

  function handleCredentialsSent() {
    if (!selected) return;
    setBusy(true);
    markAdminCredentialsSent(selected.id).then(function () {
      toast.success("Credential delivery recorded"); setSelected(null); load();
    }).catch(function (err) { toast.error(err.message); }).finally(function () { setBusy(false); });
  }

  async function retryWelcomeEmail() {
    setBusy(true);
    try {
      const welcomeEmail = await retryAdminPaymentWelcome(selected.id);
      setSelected({ ...selected, welcomeEmail });
      load();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleReissue() {
    setBusy(true);
    try {
      const result = await reissueAdminCredentials(selected.id);
      setTemporaryPassword(result.temporaryPassword);
      setSelected({ ...selected, credentialsSentAt: null });
      load();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  }

  const payments = data && data.payments ? data.payments : [];

  return (
    <>
      <div className="mb-stack-lg">
        <h1 className="font-headline-lg text-headline-lg text-text-primary mb-1">
          Payment review
        </h1>
        <p className="text-body-md text-text-secondary">
          Approve or reject ₹9 semester-access requests. Approval uses the server
          semester end date, not a date from the student.
        </p>
      </div>

      <Input id="payment-student-email" label="Student email" type="search" value={email} maxLength={254}
        onChange={(event) => setEmail(event.target.value)} className="mb-4 max-w-sm" />
      <div className="flex flex-wrap gap-2 mb-6">
        {["pending", "approved", "rejected", ""].map(function (value) {
          const label = value || "All";
          const active = status === value;
          return (
            <button
              key={label}
              type="button"
              onClick={function () {
                setStatus(value);
              }}
              className={
                "px-4 py-2 rounded-lg text-label-md font-semibold border transition-colors " +
                (active
                  ? "bg-primary text-white border-primary"
                  : "bg-white text-text-primary border-border-subtle hover:bg-surface-low")
              }
            >
              {label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <Skeleton type="row" count={4} />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : payments.length === 0 ? (
        <EmptyState icon="payments" title="No payments" description="Nothing to review in this filter." />
      ) : (
        <div className="bg-white rounded-xl border border-border-subtle overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-border-subtle text-label-sm uppercase tracking-wide text-text-muted">
                <th className="px-4 py-3">Student</th>
                <th className="px-4 py-3">Reference</th>
                <th className="px-4 py-3">Amount</th>
                <th className="px-4 py-3">UTR</th>
                <th className="px-4 py-3">Submitted</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Review</th>
              </tr>
            </thead>
            <tbody>
              {payments.map(function (row) {
                return (
                  <tr key={row.id} className="border-b border-border-subtle last:border-0">
                    <td className="px-4 py-3">
                      <div className="font-label-md text-text-primary">{row.studentName || "Student"}</div>
                      <div className="text-body-sm text-text-muted">{row.studentEmail}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-body-sm">{row.paymentReference}</td>
                    <td className="px-4 py-3">₹{row.amountRupees}</td>
                    <td className="px-4 py-3 text-body-sm">{row.utr || "—"}</td>
                    <td className="px-4 py-3 text-body-sm">
                      {row.submittedAt ? formatDateTime(row.submittedAt) : formatDateTime(row.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={statusVariant(row.status)}>{row.status}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={function () {
                          setBankReference("");
                          setBankCreditConfirmed(false);
                          setNote("");
                          setSelected(row);
                        }}
                      >
                        Open
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={!!selected}
        onClose={function () {
          if (!busy) {
            setTemporaryPassword("");
            setSelected(null);
          }
        }}
        title={selected ? "Review " + selected.paymentReference : "Review payment"}
        footer={
          temporaryPassword ? null : selected && selected.status === "pending" ? (
            <div className="flex flex-wrap gap-3 justify-end">
              <Button variant="danger" onClick={handleReject} loading={busy}>
                Reject
              </Button>
              <Button onClick={handleApprove} loading={busy} disabled={!canApprove}>
                Approve
              </Button>
            </div>
          ) : selected?.status === "approved" ? (
            <div className="flex flex-wrap gap-3 justify-end">
              {selected.welcomeEmail?.canRetry && <Button onClick={retryWelcomeEmail} loading={busy}>Retry welcome email</Button>}
              {selected.canReissueCredentials && <Button variant="secondary" onClick={handleReissue} loading={busy}>Reissue temporary password</Button>}
              {selected.canReissueCredentials && !selected.credentialsSentAt && <Button onClick={handleCredentialsSent} loading={busy}>Mark credentials sent</Button>}
            </div>
          ) : null
        }
      >
        {selected ? (
          <div className="space-y-4">
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-body-sm">
              <div>
                <dt className="text-text-muted">Student</dt>
                <dd className="text-text-primary">{selected.studentName}</dd>
              </div>
              <div>
                <dt className="text-text-muted">Email</dt>
                <dd className="text-text-primary break-all">{selected.studentEmail}</dd>
              </div>
              <div>
                <dt className="text-text-muted">Amount</dt>
                <dd className="text-text-primary">₹{selected.amountRupees}</dd>
              </div>
              <div>
                <dt className="text-text-muted">UTR</dt>
                <dd className="text-text-primary">{selected.utr || "—"}</dd>
              </div>
              <div>
                <dt className="text-text-muted">Reviewed at</dt>
                <dd className="text-text-primary">
                  {selected.reviewedAt ? formatDateTime(selected.reviewedAt) : "Not reviewed"}
                </dd>
              </div>
              <div>
                <dt className="text-text-muted">Reviewed by</dt>
                <dd className="text-text-primary">{selected.reviewedBy || "—"}</dd>
              </div>
            </dl>
            {selected.welcomeEmail && (
              <p role="status" className="text-body-sm text-text-secondary">
                Welcome email: {selected.welcomeEmail.status === "sent" ? "accepted by email provider" : selected.welcomeEmail.status}
                {selected.welcomeEmail.status === "failed" && !selected.welcomeEmail.canRetry && ". Reopen this payment in two minutes to retry."}
              </p>
            )}
            {selected.hasScreenshot ? (
              <>
                <p className="text-body-sm text-text-muted">
                  The screenshot and UTR are supporting evidence submitted by the student. Neither is a verified bank transaction; confirm the payment before approving.
                </p>
                <AdminPaymentScreenshot paymentId={selected.id} />
              </>
            ) : (
              <p className="text-body-sm text-text-muted">No screenshot uploaded yet.</p>
            )}
            {selected.status === "pending" && selected.hasScreenshot && (
              <fieldset className="space-y-3 rounded-lg border border-border-subtle p-4">
                <legend className="font-label-md">Confirm in your bank app or statement</legend>
                <p className="text-body-sm text-text-muted">In the receiving bank account, find a posted ₹9 credit. If the reference does not match or you cannot tell which credit it is, leave this request pending. Do not use the sender receipt.</p>
                <label className="block">Reference from your bank
                  <input type="text" value={bankReference} maxLength={35} autoComplete="off"
                    className="mt-1 w-full rounded-lg border border-border-subtle px-3 py-2"
                    onChange={(event) => { setBankReference(event.target.value); setBankCreditConfirmed(false); }} />
                </label>
                <label className="flex items-start gap-2">
                  <input className="mt-1" type="checkbox" checked={bankCreditConfirmed}
                    onChange={(event) => setBankCreditConfirmed(event.target.checked)} />
                  <span>I checked the settled ₹9 credit in my bank records, not just the screenshot or a notification.</span>
                </label>
              </fieldset>
            )}
            {selected.status === "pending" ? (
              <label className="block">
                <span className="block font-label-md text-label-md text-text-primary mb-2">
                  Rejection note (optional)
                </span>
                <textarea
                  value={note}
                  onChange={function (event) {
                    setNote(event.target.value);
                  }}
                  rows={3}
                  className="w-full px-4 py-2.5 border border-border-subtle rounded-lg"
                />
              </label>
            ) : null}
            {temporaryPassword ? (
              <div className="rounded-lg border border-status-warning bg-surface-low p-4" role="status">
                <p className="font-semibold">Temporary password — copy it now</p>
                <code className="mt-2 block select-all break-all">{temporaryPassword}</code>
                <button type="button" className="mt-3 text-primary underline" onClick={function () { setTemporaryPassword(""); setSelected(null); }}>I have recorded it</button>
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>
    </>
  );
}
