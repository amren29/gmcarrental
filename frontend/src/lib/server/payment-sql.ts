// The booking table or its projection must use alias r. Keeping the net amounts
// here ensures the inbox and the payments page count every entry the same way.
export const paymentColumns = `
  COALESCE((SELECT SUM(CASE WHEN kind = 'refund' THEN -amount_sen ELSE amount_sen END)
    FROM booking_payments WHERE reference = r.reference AND kind IN ('rental','advance','refund')), 0) AS paid,
  COALESCE((SELECT SUM(CASE WHEN kind = 'release' THEN -amount_sen ELSE amount_sen END)
    FROM booking_payments WHERE reference = r.reference AND kind IN ('security','release')), 0) AS held,
  (SELECT COUNT(*) FROM booking_payments WHERE reference = r.reference) AS entry_count`;

// A transfer slip is supporting evidence only. Retain its staff link even
// when a cancellation has no ledger entries, without counting it as money.
export const hasPaymentSlip = "EXISTS (SELECT 1 FROM booking_payment_slips WHERE reference = r.reference)";

// Active rows = postings - deletions. Add back two per deletion and one
// per edit so every change advances the receipt and stale-data checks.
export const paymentRevision = `(
  (SELECT COUNT(*) FROM booking_payments WHERE reference = r.reference)
  + 2 * (SELECT COUNT(*) FROM booking_payment_voids WHERE reference = r.reference)
  + (SELECT COUNT(*) FROM booking_payment_edits WHERE reference = r.reference)
)`;
