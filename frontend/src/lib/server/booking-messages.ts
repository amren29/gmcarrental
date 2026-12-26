import type { Client } from "@libsql/client";
import { z } from "zod";
import { bankDetailsText, transferText, type MessageOptions } from "../payment-request";
import { formatSen, parseSen } from "../payments";
import { whatsAppNumber } from "../whatsapp";
import { readPaymentSettings } from "./payment-settings";
import { renderPaymentImage } from "./payment-image";
import { paymentSnapshot } from "./payments";
import { snapshotDocument, type CustomerDocument } from "./pdf/data";
import { renderDocument } from "./pdf/render";
import { effectiveStatus, referenceSchema, RequestError, type StaffRequest } from "./requests";
import { digest } from "./security";
import { CloudError, cloudMode, sendCloudDocument } from "./whatsapp-cloud";

const draftInput = z.strictObject({
  reference: referenceSchema, version: z.string().regex(/^[a-f0-9]{64}$/),
  amount: z.string().min(1).max(16),
});
const chatInput = draftInput.extend({ media: z.literal("qr").optional() });
const preparation = draftInput.extend({
  kind: z.enum(["request", "receipt", "invoice"]), amount: z.string().max(16).default(""),
});
const delivery = preparation.extend({
  media: z.enum(["pdf", "qr"]).default("pdf"),
  requestId: z.uuid(), consent: z.literal(true), sessionConfirmed: z.boolean().default(false),
}).refine(data => data.media !== "qr" || data.kind === "request");
const stale = () => new RequestError(409, "Booking, payments or payment setup changed. Close and reopen WhatsApp to review.");

async function context(db: Client, reference: string) {
  const parsed = referenceSchema.safeParse(reference);
  if (!parsed.success) throw new RequestError(400, "Choose a valid booking.");
  const [snapshot, settings] = await Promise.all([
    paymentSnapshot(db, parsed.data), readPaymentSettings(db),
  ]);
  const { booking, entries, version } = snapshot.detail;
  const { phone, pickupLocation, returnLocation }: StaffRequest = JSON.parse(String(snapshot.row.details));
  const { trip, status } = booking;
  const { account, bank, holder, qr, revision } = settings;
  const modes = { request: cloudMode("request"), invoice: cloudMode("invoice"), receipt: cloudMode("receipt"), qr: cloudMode("qr") };
  const options: MessageOptions = {
    booking, number: whatsAppNumber(phone), pickupLocation, returnLocation, modes,
    version: digest(JSON.stringify([version, revision, modes])).toString("hex"),
    hasPayments: entries.length > 0, hasQR: !!qr, transfer: account ? { bank, holder, account } : null,
    canConfirm: (status === "confirmed" || status === "active") &&
      Date.parse(trip.returnDate + "T" + trip.returnTime + ":00+08:00") > Date.now(),
  };
  return { options, snapshot, settings };
}

export async function messageOptions(db: Client, reference: string) {
  return (await context(db, reference)).options;
}

function requestAmount({ booking }: MessageOptions, input: string) {
  const { balance } = booking.summary;
  if (!balance || booking.status === "cancelled") throw new RequestError(409, "There’s no rental balance to collect.");
  const amount = parseSen(input);
  if (!amount || amount > balance) {
    throw new RequestError(400, "Enter an amount between RM 0.01 and " + formatSen(balance) + ".");
  }
  return amount;
}

// Recheck the payment destination and quote at click time. No document or send is created.
export async function paymentDraft(db: Client, input: unknown) {
  const parsed = chatInput.safeParse(input);
  if (!parsed.success) throw new RequestError(400, "Choose a booking and payment amount.");
  const { reference, version, amount, media } = parsed.data;
  const options = await messageOptions(db, reference);
  if (options.version !== version) throw stale();
  if (!options.number) throw new RequestError(422, "Check the customer’s WhatsApp number.");
  const text = transferText(options, requestAmount(options, amount), media);
  if (!text) throw new RequestError(409, media === "qr" ? "Upload a merchant QR in Payment setup first." :
    "Save a bank account in Payment setup to request payment by text.");
  return { number: options.number, text };
}

async function prepare(db: Client, data: z.infer<typeof preparation>) {
  const { kind, reference, version } = data;
  const { options, snapshot, settings } = await context(db, reference);
  if (options.version !== version) throw stale();
  const { booking, hasPayments, transfer, hasQR } = options;
  const { balance } = booking.summary;
  let document: CustomerDocument;
  let caption: string;
  if (kind === "request") {
    const amount = requestAmount(options, data.amount);
    if (!transfer && !hasQR) throw new RequestError(409, "Add your bank account or merchant QR in Payment setup first.");
    const { bank, holder, account, qr } = settings;
    const purpose = amount < balance ? "advance" : "balance";
    document = {
      ...snapshotDocument(snapshot, "invoice"), type: "request", number: "REQ-" + reference.slice(3),
      instructions: { amount, purpose, bank, holder, account, qr },
    };
    caption = [
      "GM Car Rental · " + reference,
      "Please pay " + formatSen(amount) + (purpose === "advance" ? " towards your rental." : " for your remaining rental balance."),
      ...(transfer ? [bankDetailsText(transfer)] : []),
      ...(hasQR ? ["The payment QR is in the attached PDF."] : []),
      "Use " + reference + " as the payment reference and send us proof of payment here.",
    ].join("\n");
  } else {
    if (!hasPayments) throw new RequestError(409, "Record a payment before sharing an invoice or receipt.");
    if (data.amount !== "") throw new RequestError(400, "Amounts are calculated from the booking.");
    document = snapshotDocument(snapshot, kind);
    caption = "Here is your GM Car Rental " + kind + " for booking " + reference + ".";
  }
  const filename = reference + "-" + kind + ".pdf";
  return { document, options, snapshot, caption, filename, revision: settings.revision };
}

export async function prepareMessage(db: Client, body: unknown) {
  const parsed = preparation.safeParse(body);
  if (!parsed.success) throw new RequestError(400, "Choose a booking, document and amount.");
  const { document, filename } = await prepare(db, parsed.data);
  return { filename, pdf: await renderDocument(document) };
}

async function paymentImage(document: CustomerDocument, options: MessageOptions) {
  if (document.type !== "request" || !document.instructions.qr) {
    throw new RequestError(409, "Upload a merchant QR in Payment setup first.");
  }
  const caption = transferText(options, document.instructions.amount, "qr");
  if (!caption) throw stale();
  return {
    image: await renderPaymentImage(document),
    filename: document.booking.reference + "-payment.png",
    caption,
  };
}

export async function prepareQR(db: Client, body: unknown) {
  const parsed = preparation.safeParse(body);
  if (!parsed.success || parsed.data.kind !== "request") throw new RequestError(400, "Choose a booking and payment amount.");
  const { document, options } = await prepare(db, parsed.data);
  return paymentImage(document, options);
}

// Reserve a single attempt against the same booking, ledger and merchant revision
// the staff member reviewed. Keep the provider call outside the database write.
export async function sendMessage(db: Client, body: unknown, send = sendCloudDocument) {
  const parsed = delivery.safeParse(body);
  if (!parsed.success) throw new RequestError(400, "Check the document and confirm permission to contact this customer.");
  const { requestId, kind, reference, version, sessionConfirmed, media } = parsed.data;
  const { document, options, snapshot, caption, filename, revision } = await prepare(db, parsed.data);
  const { number, modes } = options;
  if (!number) throw new RequestError(422, "Check the customer’s WhatsApp number.");
  const mode = modes[media === "qr" ? "qr" : kind];
  if (mode === "off") throw new RequestError(409, "Direct WhatsApp sending isn’t connected for this attachment.");
  if (mode === "session" && !sessionConfirmed) {
    throw new RequestError(400, "Confirm the customer messaged you on WhatsApp in the last 24 hours.");
  }
  const attachment = media === "qr"
    ? { ...await paymentImage(document, options), pdf: new Uint8Array() }
    : { filename, caption, pdf: await renderDocument(document) };
  const fingerprint = digest(JSON.stringify([
    version, kind, document.type === "request" ? document.instructions.amount : null,
  ])).toString("hex");
  const now = Date.now();
  const { row, detail } = snapshot;
  const claimed = await db.execute({
    sql: `INSERT INTO whatsapp_sends (id, reference, fingerprint, state, created_at)
          SELECT ?, r.reference, ?, 'sending', ?
          FROM rental_requests r LEFT JOIN rental_handovers h ON h.reference = r.reference
          WHERE r.reference = ? AND r.details = ? AND r.updated_at = ? AND (${effectiveStatus}) = ?
            AND (SELECT COUNT(*) FROM booking_payments WHERE reference = r.reference) = ?
            AND (SELECT revision FROM payment_settings WHERE id=1) = ?
            AND NOT EXISTS (SELECT 1 FROM whatsapp_sends WHERE fingerprint = ?
              AND state <> 'failed' AND created_at > ?)
          ON CONFLICT(id) DO NOTHING`,
    args: [requestId, fingerprint, now, reference, row.details, row.updated_at, row.status,
      detail.entries.length, revision, fingerprint, now - 120_000],
  });
  if (claimed.rowsAffected !== 1) {
    throw new RequestError(409, "Recent send attempt or booking change. Check the chat and refresh before sending again.");
  }
  const uncertain = new RequestError(502, "Sending status unknown. Check the chat before trying again.");
  let messageId: string;
  try {
    ({ messageId } = await send({ number, reference, kind, ...attachment }));
  } catch (error) {
    const failed = error instanceof CloudError && !error.uncertain;
    await db.execute({
      sql: "UPDATE whatsapp_sends SET state=? WHERE id=?", args: [failed ? "failed" : "unknown", requestId],
    }).catch(() => undefined);
    if (failed) throw new RequestError(502, "WhatsApp did not accept the attachment. Check your connection and messaging settings.");
    throw uncertain;
  }
  try {
    await db.execute({
      sql: "UPDATE whatsapp_sends SET state='accepted',message_id=? WHERE id=?", args: [messageId, requestId],
    });
  } catch {
    throw uncertain;
  }
  return { accepted: true };
}
