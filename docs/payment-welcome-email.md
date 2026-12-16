# Payment welcome emails and first-time password setup

New, manually approved payments queue one welcome email for the linked student's checkout email. Approval and entitlement are unchanged. An existing student receives their regular sign-in link; no password or account verification state is changed. For a newly provisioned student, the link lets them choose a password without an OTP. It expires 12 hours after issuance and is consumed only when a password is saved, not when an email scanner visits the link.

The invite is a high-entropy capability. It uses a same-site URL fragment that is removed before React renders, and is submitted in a CSRF-protected POST. It is not included in admin API responses, analytics, or provider-error logs. The database stores a hash and an independent random nonce for idempotent provider retries, not the URL or plaintext token. Setup is bound to the originally created student and their credential version. Setup revokes earlier sessions and unused reset authorizations. The existing 6-digit Forgot Password flow is unchanged.

## Release and recovery

- Apply the additive migration and verify exact frontend and backend revisions before enabling `PAYMENT_WELCOME_EMAIL_ENABLED=true`. It is off by default. Do not change credentials or trigger a resend to real students merely to test deployment.
- Confirm the existing Resend sender is verified for the StudyKarle production sender, existing allowances cover transactional mail, and **click tracking is off** for the transactional sender so the setup link is never rewritten through a tracking redirect. There are no new services, subscriptions, or credentials.
- This does not send to past approvals and never emails temporary passwords. On a new approval, delivery is attempted only after the transaction commits. If the app or provider fails, Payment review displays a queued/failed delivery and permits a retry, without reapproving the payment. “Sent” means provider acceptance, not proof a recipient received or read it.
- Disable the flag to stop new welcome emails. Already-issued invitations can still complete until expiry. The standard Forgot Password page remains a fallback. Existing records can still use the existing admin recovery controls.
- Test only with synthetic accounts and stubbed provider responses for CI. Any later owner-approved live delivery test must use an address controlled by the team, never a real student.
