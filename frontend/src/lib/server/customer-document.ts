import type { Client } from "@libsql/client";
import { z } from "zod";
import { paymentSnapshot } from "./payments";
import { snapshotDocument } from "./pdf/data";
import { RequestError, statusSchema, verifyBookingPhone } from "./requests";

const selection = z.strictObject({
  ...statusSchema.shape,
  type: z.enum(["invoice", "receipt"]),
});

export async function customerDocument(db: Client, body: unknown) {
  const parsed = selection.safeParse(body);
  const unavailable = new RequestError(404, "Check your reference and phone number. Documents are available after confirmation.");
  if (!parsed.success) throw unavailable;
  const { reference, phone, type } = parsed.data;
  // Verify the number on the same snapshot that supplies the PDF. Never use
  // a previous successful tracking lookup as permission to read a document.
  const snapshot = await paymentSnapshot(db, reference).catch(error => {
    if (error instanceof RequestError && (error.status === 409 || error.status === 404)) throw unavailable;
    throw error;
  });
  verifyBookingPhone(JSON.parse(String(snapshot.row.details)), phone);
  if (!["confirmed", "active", "returned"].includes(snapshot.detail.booking.status)) throw unavailable;
  if (type === "receipt" && !snapshot.detail.entries.length) {
    throw new RequestError(409, "Your receipt will be available after the rental team records a payment.");
  }
  return snapshotDocument(snapshot, type);
}
