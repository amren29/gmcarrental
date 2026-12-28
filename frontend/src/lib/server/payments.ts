import type { Client, Row, Transaction } from "@libsql/client";
import { z } from "zod";
import {
  afterPaymentRemoval, parseSen, paymentLimit, paymentMethods, summarizePayments, type PaymentBooking,
  type PaymentDetailData, type PaymentEntry, type PaymentKind, type PaymentMethod,
} from "../payments";
import { malaysiaToday } from "../rental";
import { paymentColumns, paymentRevision } from "./payment-sql";
import { effectiveStatus, referenceSchema, RequestError, type StaffRequest, type Status } from "./requests";
import { digest, sessionUser } from "./security";

const inputSchema = z.strictObject({
  reference: referenceSchema,
  version: z.string().regex(/^[a-f0-9]{64}$/),
  requestId: z.uuid(),
  kind: z.enum(["advance", "rental", "security", "refund", "release"]),
  amount: z.string().max(16),
  method: z.enum(paymentMethods),
  paidOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  note: z.string().trim().max(250).regex(/^[^\p{Cc}]*$/u).default(""),
});

const bookingQuery = `SELECT r.reference, r.details, r.updated_at, r.created_at, r.starts,
    ${effectiveStatus} AS status, ${paymentColumns}, ${paymentRevision} AS payment_revision
  FROM rental_requests r LEFT JOIN rental_handovers h ON h.reference = r.reference`;

function toBooking(row: Row): PaymentBooking {
  const { name, vehicleName, trip, quote }: StaffRequest = JSON.parse(String(row.details));
  const status = row.status as Status;
  return {
    reference: String(row.reference), status, name, vehicleName, trip,
    summary: summarizePayments(status, quote, Number(row.paid), Number(row.held)),
  };
}

function toEntry(row: Row): PaymentEntry {
  return {
    id: String(row.id), kind: row.kind as PaymentKind, amount: Number(row.amount_sen),
    method: row.method as PaymentMethod, paidOn: String(row.paid_on),
    note: String(row.note), createdAt: String(row.created_at),
  };
}

export async function paymentSnapshot(db: Client | Transaction, reference: string) {
  const statements = [
    { sql: bookingQuery + " WHERE r.reference = ?", args: [reference] },
    { sql: `SELECT * FROM booking_payments WHERE reference = ?
            ORDER BY paid_on DESC, created_at DESC, rowid DESC`, args: [reference] },
  ];
  const [request, log] = "transaction" in db ? await db.batch(statements, "read") : await db.batch(statements);
  const row = request.rows[0];
  if (!row) throw new RequestError(404, "Booking not found.");
  if (row.status === "pending" || row.status === "declined") {
    throw new RequestError(409, "Confirm the booking before recording payments.");
  }
  const booking = toBooking(row);
  const entries = log.rows.map(toEntry);
  const revision = Number(row.payment_revision);
  const version = digest(JSON.stringify([
    reference, row.status, row.details, row.updated_at, revision,
  ])).toString("hex");
  return { row, detail: { booking, entries, version, revision } };
}

export async function readPayments(db: Client, reference: string): Promise<PaymentDetailData> {
  const parsed = referenceSchema.safeParse(reference);
  if (!parsed.success) throw new RequestError(400, "Choose a valid booking reference.");
  return (await paymentSnapshot(db, parsed.data)).detail;
}

function validatePayment(body: unknown) {
  const parsed = inputSchema.safeParse(body);
  if (!parsed.success) throw new RequestError(400, "Check the booking, payment details and note.");
  const { paidOn } = parsed.data;
  const date = new Date(paidOn + "T00:00:00Z");
  if (!Number.isFinite(date.valueOf()) || !date.toISOString().startsWith(paidOn) || paidOn > malaysiaToday()) {
    throw new RequestError(400, "Use a valid payment date up to today in Sabah.");
  }
  const amount = parseSen(parsed.data.amount);
  if (!amount) throw new RequestError(400, "Enter a positive RM amount with up to two decimal places.");
  return { ...parsed.data, amount };
}

export async function recordPayment(db: Client, body: unknown): Promise<PaymentDetailData> {
  const data = validatePayment(body);
  const { reference, kind, requestId, amount, paidOn, method, note } = data;
  const { row, detail } = await paymentSnapshot(db, reference);
  const stale = new RequestError(409, "This booking or its payments changed. Reload and review the latest balance.");
  // A retry after a lost response must not record the same money a second time.
  function alreadyRecorded(current: PaymentDetailData) {
    const prior = current.entries.find(entry => entry.id === requestId);
    if (!prior) return false;
    if (prior.kind !== kind || prior.amount !== amount || prior.method !== method ||
        prior.paidOn !== paidOn || prior.note !== note) {
      throw new RequestError(409, "This entry was already used. Reload the payment history.");
    }
    return true;
  }
  if (alreadyRecorded(detail)) return detail;
  if (data.version !== detail.version) throw stale;
  if (amount > paymentLimit(detail.booking.summary, kind)) {
    throw new RequestError(400, kind === "refund" || kind === "release"
      ? "You can only return the amount still on record."
      : "This exceeds the outstanding amount. Check the balance and payment type.");
  }

  // Reject concurrent edits and retries of an entry that has since been removed.
  const write = await db.execute({
    sql: `INSERT INTO booking_payments (id, reference, kind, amount_sen, method, paid_on, note, created_at)
          SELECT ?, r.reference, ?, ?, ?, ?, ?, ?
          FROM rental_requests r LEFT JOIN rental_handovers h ON h.reference = r.reference
          WHERE r.reference = ? AND r.details = ? AND r.updated_at = ? AND (${effectiveStatus}) = ?
            AND ${paymentRevision} = ?
            AND NOT EXISTS (SELECT 1 FROM booking_payment_voids WHERE id = ?)
          ON CONFLICT(id) DO NOTHING`,
    args: [requestId, kind, amount, method, paidOn, note, new Date().toISOString(),
      reference, row.details, row.updated_at, row.status, detail.revision, requestId],
  });
  const latest = await readPayments(db, reference);
  if (write.rowsAffected !== 1 && !alreadyRecorded(latest)) throw stale;
  return latest;
}

const correction = z.strictObject({
  reference: referenceSchema,
  entryId: z.uuid(),
  version: z.string().regex(/^[a-f0-9]{64}$/),
});

export async function deletePayment(db: Client, token: string, input: unknown): Promise<PaymentDetailData> {
  const parsed = correction.safeParse(input);
  if (!parsed.success) throw new RequestError(400, "Choose a payment from this booking’s history.");
  const { reference, entryId, version } = parsed.data;
  const tx = await db.transaction("write");
  try {
    const actor = await sessionUser(tx, token);
    if (actor?.id !== "superadmin" || actor.role !== "admin") {
      throw new RequestError(403, "Only the Super Admin can delete a payment.");
    }
    const { detail } = await paymentSnapshot(tx, reference);
    const entry = detail.entries.find(item => item.id === entryId);
    if (!entry || version !== detail.version) {
      throw new RequestError(409, "The payment history changed. Refresh and review the entry again.");
    }
    if (!afterPaymentRemoval(detail.booking, entry)) {
      throw new RequestError(409, "This entry covers a refund or deposit return. Check the outgoing entries first.");
    }
    const sending = await tx.execute({
      sql: "SELECT 1 FROM whatsapp_sends WHERE reference = ? AND state = 'sending' AND created_at > ? LIMIT 1",
      args: [reference, Date.now() - 120_000],
    });
    if (sending.rows.length) {
      throw new RequestError(409, "A WhatsApp message is being sent. Try again in two minutes.");
    }

    // Move only the selected entry out of the active ledger. A failure rolls
    // back the correction log and the removal together.
    const [, removed] = await tx.batch([
      {
        sql: `INSERT INTO booking_payment_voids (id, reference, kind, amount_sen, paid_on, voided_at, voided_by)
              VALUES (?, ?, ?, ?, ?, ?, ?)`,
        args: [entry.id, reference, entry.kind, entry.amount, entry.paidOn, new Date().toISOString(), actor.id],
      },
      { sql: "DELETE FROM booking_payments WHERE reference = ? AND id = ?", args: [reference, entryId] },
    ]);
    if (removed.rowsAffected !== 1) throw new RequestError(409, "Refresh the payment history before trying again.");
    const updated = await paymentSnapshot(tx, reference);
    await tx.commit();
    return updated.detail;
  } finally {
    tx.close();
  }
}

export const paymentFilters = ["all", "outstanding", "paid", "held", "refunds"] as const;
export type PaymentFilter = typeof paymentFilters[number];

const overview = `WITH bookings AS (
  ${bookingQuery}
  WHERE r.status = 'confirmed' OR (r.status = 'cancelled' AND
    EXISTS (SELECT 1 FROM booking_payments WHERE reference = r.reference))
), amounts AS (
  SELECT *, CASE WHEN status = 'cancelled' THEN 0 ELSE 100 * json_extract(details, '$.quote.total') END AS total,
    CASE WHEN status IN ('cancelled','returned') THEN 0 ELSE 100 * json_extract(details, '$.quote.deposit') END AS target
  FROM bookings
)`;

export async function listPayments(db: Client, filter: PaymentFilter, search: string, page: number) {
  const size = 20;
  const where = {
    all: "1",
    outstanding: "paid < total",
    paid: "paid = total AND status != 'cancelled'",
    held: "held > 0",
    refunds: "paid > total OR held > target",
  }[filter];
  const [summary, results] = await db.batch([
    { sql: `${overview} SELECT SUM(paid) AS paid, SUM(held) AS held,
          SUM(MAX(0, total - paid)) AS balance,
          SUM(MAX(0, paid - total) + MAX(0, held - target)) AS refunds FROM amounts`, args: [] },
    // Refunds apply to the rental as a whole. Show gross booking deposits alongside net paid.
    { sql: `${overview} SELECT amounts.*,
          COALESCE((SELECT SUM(amount_sen) FROM booking_payments
            WHERE reference = amounts.reference AND kind = 'advance'), 0) AS booking_deposit
          FROM amounts WHERE (${where})
          AND (? = '' OR instr(lower(reference || ' ' || json_extract(details,'$.name') || ' ' ||
              json_extract(details,'$.vehicleName')), lower(?)) > 0)
          ORDER BY created_at DESC, reference DESC LIMIT ? OFFSET ?`,
      args: [search, search, size + 1, (page - 1) * size] },
  ], "read");
  const row = summary.rows[0];
  return {
    totals: { paid: Number(row.paid), held: Number(row.held), balance: Number(row.balance), refunds: Number(row.refunds) },
    items: results.rows.slice(0, size).map(item => ({ ...toBooking(item), bookingDeposit: Number(item.booking_deposit) })),
    hasMore: results.rows.length > size,
  };
}
