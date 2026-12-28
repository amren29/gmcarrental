import { bookingSummaryLines, confirmationText } from "./booking-edit";
import { formatSen, type PaymentSummary } from "./payments";
import type { StaffRequest } from "./server/requests";

export type BookingDocument = "invoice" | "receipt";

// Only a Malaysian mobile prefix is unambiguous without a country code.
// Accept formatting from the booking form, but never discard arbitrary characters.
export function whatsAppNumber(phone: string): string | null {
  if (phone.length > 32) return null;
  const grouped = phone.trim().replace(/\((\d+)\)/g, "$1");
  if (!/^\+?\d(?:[ -]?\d)*$/.test(grouped)) return null;
  const compact = grouped.replace(/[ -]/g, "");
  const digits = compact.startsWith("01") ? "6" + compact : compact.replace(/^(?:\+|00)/, "");
  if (!/^[1-9]\d{7,14}$/.test(digits) || /^(\d)\1+$/.test(digits)) return null;
  if (digits.startsWith("60") && !/^601\d{8,9}$/.test(digits)) return null;
  if (digits.startsWith("1") && !/^1\d{10}$/.test(digits)) return null;
  return digits;
}

export function whatsAppMessage(
  item: Parameters<typeof confirmationText>[0],
  document: BookingDocument | null,
  hasPayments: boolean,
  now = Date.now(),
): string | null {
  const open = item.status === "confirmed" || item.status === "active";
  if (document === null) {
    const end = Date.parse(item.trip.returnDate + "T" + item.trip.returnTime + ":00+08:00");
    return open && end > now ? confirmationText(item) : null;
  }
  // Legacy text drafts use the same payment gate as PDF sharing.
  if (!open && item.status !== "returned" && !(document === "receipt" && item.status === "cancelled")) return null;
  if (!hasPayments) return null;
  return "Here is your GM Car Rental " + document + " for booking " + item.reference + ".";
}

// A link belongs to one staff decision. A new proposal, a calendar correction
// or a later decision invalidates it, even if the same car is still booked.
export function canShareChange(item: StaffRequest, now = Date.now()) {
  return item.status === "confirmed" && !item.proposedTrip && !!item.changeDecisionId &&
    (item.changeOutcome === "approved" || item.changeOutcome === "declined") &&
    Date.parse(item.trip.returnDate + "T" + item.trip.returnTime + ":00+08:00") > now;
}

export function tripChangeMessage(
  item: StaffRequest & { payment: PaymentSummary | null }, decisionId: string, now = Date.now(),
): string | null {
  if (item.changeDecisionId !== decisionId || !canShareChange(item, now)) return null;
  const { payment } = item;
  // Always use the confirmed itinerary, including after a declined request.
  return [
    item.changeOutcome === "approved"
      ? "GM Car Rental has approved your change request. Your updated booking is confirmed."
      : "GM Car Rental has declined your change request. Your original booking remains confirmed.",
    "",
    ...bookingSummaryLines(item),
    ...(item.destination ? ["Destination · " + item.destination] : []),
    ...(payment && payment.paid > 0 ? [
      "",
      "Rental paid · " + formatSen(payment.paid),
      payment.credit ? "Rental credit · " + formatSen(payment.credit) : "Rental balance · " + formatSen(payment.balance),
    ] : []),
    ...(payment?.held ? ["Security deposit held · " + formatSen(payment.held)] : []),
  ].join("\n");
}
