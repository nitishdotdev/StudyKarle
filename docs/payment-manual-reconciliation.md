# Manual ₹9 payment reconciliation

The receiving bank ledger is the authoritative record. A checkout record, screenshot, sender receipt, UTR typed by the student, notification or SMS does not verify payment. StudyKarle does not connect to your bank or claim automatic bank verification.

1. Open the receiving bank account in its official app or statement outside StudyKarle. Locate one posted ₹9 INR credit and obtain that credit’s transaction reference directly from the bank record.
2. Open the corresponding pending request. Compare the bank credit to the request. If the reference differs, the credit is not settled, it was previously used, or identification is ambiguous, leave the request pending and resolve through support. Do not make a second access grant.
3. Enter the bank reference (not a copy of the student entry), check the confirmation, and approve. The server matches (or records, if missing) the normalized reference, rejects duplicates on non-rejected requests, and records the admin attestation in the same transaction as approval. The audit event records reference source, not an extra copy of bank details. The welcome email is only attempted after commit.
4. An existing approval remains idempotent. For an email delivery issue retry delivery, not the payment. Approval uses the server’s existing expiry policy.

Regular admin deletion is blocked for accounts with any linked checkout, payment or access record, even an unfinished checkout. This protects history; handle a genuine deletion request through a separately reviewed policy instead of a hard delete. An unlinked guest email claim alone is not an account link. No historic access is restored automatically on account recreation.

No provider integration, new infrastructure, price change or database migration is required. Coordinate frontend and backend rollout; old open admin pages should be refreshed after deployment so the required confirmation form is available.
