import type { Trip } from "./rental";
import type { Status } from "./server/requests";

export const paymentKinds = {
  rental: "Rental payment",
  advance: "Booking deposit",
  security: "Security deposit",
  refund: "Rental refund",
  release: "Deposit return",
} as const;
export const paymentMethods = ["Cash", "Bank transfer", "DuitNow QR", "Card", "E-wallet", "Other"] as const;
export type PaymentKind = keyof typeof paymentKinds;
export type PaymentMethod = typeof paymentMethods[number];

// All ledger and summary amounts are integer sen. Quotes are stored in whole RM.
export type PaymentEntry = {
  id: string;
  kind: PaymentKind;
  amount: number;
  method: PaymentMethod;
  paidOn: string;
  note: string;
  createdAt: string;
};
export type PaymentChangeValues = Pick<PaymentEntry, "amount" | "paidOn"> & { method: PaymentMethod | null };
export const correctionReasonLimit = 250;
export function validCorrectionReason(reason: string) {
  return reason.length <= correctionReasonLimit && /[\p{L}\p{N}]/u.test(reason) && !/[\p{Cc}]/u.test(reason);
}

export type PaymentChange = {
  action: "edit" | "delete";
  entryId: string;
  kind: PaymentKind;
  changedAt: string;
  reason: string | null;
  actor: { name: string; username: string | null };
  before: PaymentChangeValues;
  after: PaymentChangeValues | null;
};

export type PaymentSummary = {
  total: number;
  paid: number;
  balance: number;
  credit: number;
  deposit: number;
  held: number;
  depositDue: number;
  returnDue: number;
  state: "Unpaid" | "Part paid" | "Paid" | "Credit" | "Cancelled";
};
export type PaymentBooking = {
  reference: string;
  status: Status;
  name: string;
  vehicleName: string;
  trip: Trip;
  summary: PaymentSummary;
  refundRestricted?: boolean;
};
export type PaymentDetailData = { booking: PaymentBooking; entries: PaymentEntry[]; version: string; revision: number };

const currency = new Intl.NumberFormat("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export function formatSen(amount: number) {
  return "RM " + currency.format(amount / 100);
}

export function parseSen(input: string) {
  const match = /^([0-9]{1,12})(?:\.([0-9]{1,2}))?$/.exec(input.trim());
  if (!match) return null;
  const sen = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return sen > 0 ? sen : null;
}

export function summarizePayments(
  status: Status, quote: { total: number; deposit: number }, paid: number, held: number,
): PaymentSummary {
  return totalsInSen(status, quote.total * 100, quote.deposit * 100, paid, held);
}

function totalsInSen(status: Status, rent: number, security: number, paid: number, held: number): PaymentSummary {
  const cancelled = status === "cancelled" || status === "declined";
  const finished = cancelled || status === "returned";
  const total = cancelled ? 0 : rent;
  const deposit = cancelled ? 0 : security;
  const balance = Math.max(0, total - paid);
  const credit = Math.max(0, paid - total);
  const depositDue = finished ? 0 : Math.max(0, deposit - held);
  const returnDue = finished ? held : Math.max(0, held - deposit);
  const state = credit ? "Credit" : cancelled ? "Cancelled" : !balance ? "Paid" : paid ? "Part paid" : "Unpaid";
  return { total, paid, balance, credit, deposit, held, depositDue, returnDue, state };
}

// Used for both the staff preview and the locked server-side check.
function adjustedSummary({ summary, status }: PaymentBooking, entry: PaymentEntry, amount: number) {
  let { paid, held } = summary;
  const delta = amount - entry.amount;
  switch (entry.kind) {
    case "advance":
    case "rental": paid += delta; break;
    case "refund": paid -= delta; break;
    case "security": held += delta; break;
    case "release": held -= delta; break;
  }
  if (paid < 0 || held < 0) return null;
  return totalsInSen(status, summary.total, summary.deposit, paid, held);
}

export function afterPaymentRemoval(booking: PaymentBooking, entry: PaymentEntry) {
  return adjustedSummary(booking, entry, 0);
}

export const refundRestriction = "From 24 hours before pick-up, only rental overpayments can be refunded.";

export function previewPaymentEdit(booking: PaymentBooking, entry: PaymentEntry, amount: number | null) {
  if (amount === null || !Number.isSafeInteger(amount) || amount <= 0) {
    return { error: "Enter a positive amount with up to two decimal places." };
  }
  // Only the increase uses the available balance. A price change or a subsequent
  // refund must not prevent a correction to the method or date alone.
  const maximum = entry.amount + paymentLimit(booking, entry.kind);
  if (amount > maximum && entry.kind === "refund" && booking.refundRestricted) {
    return { error: refundRestriction + " Maximum " + formatSen(maximum) + "." };
  }
  if (amount > maximum) return { error: "This entry cannot exceed " + formatSen(maximum) + "." };
  const summary = adjustedSummary(booking, entry, amount);
  if (!summary) {
    return { error: entry.kind === "security"
      ? "The remaining deposit must cover the recorded return."
      : "The remaining payments must cover the recorded refund." };
  }
  return { summary };
}

export function paymentLimit({ summary, refundRestricted }: PaymentBooking, kind: PaymentKind) {
  switch (kind) {
    case "security": return summary.depositDue;
    case "refund": return refundRestricted ? summary.credit : summary.paid;
    case "release": return summary.held;
    default: return summary.balance;
  }
}
