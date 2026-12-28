import type { Client } from "@libsql/client";
import { dayLabel, timeLabel } from "../format-trip";
import { bankDetailsText } from "../payment-request";
import { formatSen, summarizePayments } from "../payments";
import { whatsAppNumber } from "../whatsapp";
import { paymentColumns, paymentRevision } from "./payment-sql";
import { effectiveStatus, referenceSchema, RequestError, type StaffRequest } from "./requests";
import { digest } from "./security";

// The staff route reads this once to preview and again before opening WhatsApp.
// The booking, live ledger and payment destination come from a single snapshot.
export async function balanceReminder(db: Client, reference: string, expectedVersion?: string) {
  const ref = referenceSchema.safeParse(reference);
  if (!ref.success || (expectedVersion !== undefined && !/^[a-f0-9]{64}$/.test(expectedVersion))) {
    throw new RequestError(400, "Choose a booking and review the reminder again.");
  }
  const { rows: [row] } = await db.execute({
    sql: `SELECT r.details, r.updated_at, r.status AS original_status, ${effectiveStatus} AS status,
                 ${paymentColumns}, ${paymentRevision} AS payment_revision,
                 s.bank, s.holder, s.account, s.revision AS setup_revision
          FROM rental_requests r LEFT JOIN rental_handovers h ON h.reference = r.reference
          JOIN payment_settings s ON s.id = 1 WHERE r.reference = ?`,
    args: [ref.data],
  });
  if (!row) throw new RequestError(404, "This booking is no longer available.");
  const { phone, vehicleName, trip, quote }: StaffRequest = JSON.parse(String(row.details));
  if (row.original_status !== "confirmed" ||
      (row.status !== "confirmed" && row.status !== "active" && row.status !== "returned")) {
    throw new RequestError(409, "Only confirmed, active or returned bookings can receive a reminder.");
  }
  const { balance } = summarizePayments(row.status, quote, Number(row.paid), Number(row.held));
  if (!(balance > 0)) throw new RequestError(409, "There’s no rental balance to collect.");
  const number = typeof phone === "string" && whatsAppNumber(phone);
  if (!number) throw new RequestError(422, "Check the customer’s WhatsApp number and country code.");
  const transfer = row.bank && row.holder && row.account
    ? { bank: String(row.bank), holder: String(row.holder), account: String(row.account) } : null;
  const text = [
    "Hi, this is a friendly reminder from GM Car Rental.",
    "",
    "Booking " + ref.data + " · " + vehicleName,
    "Pick-up · " + dayLabel(trip.pickupDate) + " at " + timeLabel(trip.pickupTime),
    "Return · " + dayLabel(trip.returnDate) + " at " + timeLabel(trip.returnTime),
    "All times are local to Sabah.",
    "",
    "Remaining rental balance · " + formatSen(balance),
    "",
    ...(transfer ? [bankDetailsText(transfer), "Please use " + ref.data + " as the transfer reference."]
      : ["Please reply here for payment instructions."]),
    "",
    "If you’ve already paid, please send us your payment slip so we can update your booking. Thank you!",
  ].join("\n");
  const version = digest(JSON.stringify([
    ref.data, row.status, row.updated_at, row.payment_revision, row.setup_revision, number, text,
  ])).toString("hex");
  if (expectedVersion !== undefined && expectedVersion !== version) {
    throw new RequestError(409, "The booking, balance or payment details changed. Review a new reminder.");
  }
  return { reference: ref.data, number, text, version };
}
