import { confirmationText } from "./booking-edit";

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
  // Documents are downloaded separately. Never send a staff URL or a payment note.
  if (!open && item.status !== "returned" && !(document === "receipt" && item.status === "cancelled")) return null;
  if (document === "receipt" && !hasPayments) return null;
  return "Here is your GM Car Rental " + document + " for booking " + item.reference + ".";
}
