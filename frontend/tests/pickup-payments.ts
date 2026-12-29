import { randomUUID } from "node:crypto";
import type { Client } from "@libsql/client";
import { malaysiaToday } from "../src/lib/rental";
import { readPayments, recordPayment } from "../src/lib/server/payments";

// Exercise the normal ledger for pickup fixtures, including zero-deposit
// agreements and revised quotes that already have partial payments.
export async function settleForPickup(db: Client, reference: string) {
  let detail = await readPayments(db, reference);
  for (const kind of ["rental", "security"] as const) {
    const { balance, depositDue } = detail.booking.summary;
    const due = kind === "rental" ? balance : depositDue;
    if (!due) continue;
    detail = await recordPayment(db, {
      reference, kind, version: detail.version, requestId: randomUUID(),
      amount: (due / 100).toFixed(2), method: "Cash", paidOn: malaysiaToday(),
    });
  }
}
