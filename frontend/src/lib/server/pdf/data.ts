import type { Client } from "@libsql/client";
import type { BookingDocument } from "../../whatsapp";
import { malaysiaToday } from "../../rental";
import { paymentSnapshot } from "../payments";
import { referenceSchema, RequestError, type StaffRequest } from "../requests";

// Preserve the same database snapshot for the quote, handovers and ledger.
// Only these customer-facing fields are passed to the PDF renderer.
export async function documentData(
  db: Client, reference: string, type: BookingDocument, expectedVersion?: string,
) {
  const ref = referenceSchema.safeParse(reference);
  if (!ref.success) throw new RequestError(400, "Choose a valid booking.");
  return snapshotDocument(await paymentSnapshot(db, ref.data), type, expectedVersion);
}

export function snapshotDocument(
  { row, detail }: Awaited<ReturnType<typeof paymentSnapshot>>, type: BookingDocument, expectedVersion?: string,
) {
  if (expectedVersion !== undefined && expectedVersion !== detail.version) {
    throw new RequestError(409, "This booking or its payments changed. Refresh before generating a new PDF.");
  }
  if (type === "invoice" && detail.booking.status === "cancelled") {
    throw new RequestError(409, "This booking has been cancelled. No invoice is payable.");
  }
  if (type === "receipt" && !detail.entries.length) {
    throw new RequestError(409, "Record a payment before preparing a receipt.");
  }
  const { pickupLocation, returnLocation, extras, quote }: StaffRequest = JSON.parse(String(row.details));
  const id = detail.booking.reference.slice(3);
  const number = type === "invoice" ? "INV-" + id : "RCT-" + id + "-" + String(detail.entries.length).padStart(2, "0");
  return {
    type, number, issuedOn: malaysiaToday(), booking: detail.booking,
    pickupLocation, returnLocation, extras, days: quote.days,
    rental: quote.rental * 100, extraCharge: quote.extras * 100,
    pickupFee: (quote.pickupFee ?? 0) * 100, returnFee: (quote.returnFee ?? 0) * 100,
    outsideFee: (quote.outsideFee ?? 0) * 100,
    entries: type === "invoice" ? [] : detail.entries.map(({ kind, method, paidOn, amount }) => ({
      kind, method, paidOn, amount,
    })).reverse(),
  };
}

type BaseDocument = Awaited<ReturnType<typeof documentData>>;
export type CustomerDocument = BaseDocument | (Omit<BaseDocument,"type"> & {
  type: "request";
  instructions: {
    bank: string;
    holder: string;
    account: string;
    qr: Uint8Array | null;
    amount: number;
    purpose: "balance" | "advance";
  };
});
