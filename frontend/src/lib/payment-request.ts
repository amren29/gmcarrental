import { dayLabel, timeLabel } from "./format-trip";
import { formatSen, type PaymentBooking } from "./payments";

export type MessageKind = "request" | "invoice" | "receipt";
export type MessageOptions = {
  booking: PaymentBooking;
  version: string;
  number: string | null;
  pickupLocation: string;
  returnLocation: string;
  hasPayments: boolean;
  canConfirm: boolean;
  hasQR: boolean;
  transfer: { bank: string; holder: string; account: string } | null;
  modes: Record<MessageKind | "qr", "off" | "session" | "template">;
};

export function bankDetailsText(transfer: NonNullable<MessageOptions["transfer"]>) {
  return [
    "Bank · " + transfer.bank,
    "Account holder · " + transfer.holder,
    "Account number · " + transfer.account,
  ].join("\n");
}

// The staff route rechecks the booking and destination before redirecting to WhatsApp.
export function paymentRequestPath({ booking, version }: MessageOptions, amount: string, media: "text" | "qr") {
  const params = new URLSearchParams({ reference: booking.reference, document: "request", amount: amount.trim(), version });
  if (media === "qr") params.set("media", "qr");
  return "/admin/bookings/whatsapp?" + params;
}

export function transferText(options: MessageOptions, amount: number, media: "text" | "qr" = "text") {
  const { booking, transfer, pickupLocation, returnLocation } = options;
  const { reference, vehicleName, trip, summary } = booking;
  if ((media === "qr" ? !options.hasQR : !transfer) || amount <= 0 || amount > summary.balance) return null;
  return [
    booking.status === "confirmed" ? "Your GM Car Rental booking is confirmed." : "GM Car Rental · Payment request",
    reference + " · " + vehicleName,
    "Pick-up · " + dayLabel(trip.pickupDate) + " at " + timeLabel(trip.pickupTime) + " · " + pickupLocation,
    "Return · " + dayLabel(trip.returnDate) + " at " + timeLabel(trip.returnTime) + " · " + returnLocation,
    "All times are local to Sabah.",
    "",
    "Rental total · " + formatSen(summary.total),
    "Rental balance · " + formatSen(summary.balance),
    (amount === summary.balance ? "Please pay " : "Please pay a booking deposit of ") + formatSen(amount) + ".",
    "Rental balance after payment · " + formatSen(summary.balance - amount),
    ...(summary.depositDue ? ["Separate security deposit due · " + formatSen(summary.depositDue)] : []),
    "",
    ...(media === "qr" ? ["To pay by QR, scan our payment code and enter the requested amount."] : []),
    ...(transfer ? [bankDetailsText(transfer)] : []),
    "",
    "Use " + reference + " as the transfer reference and send us proof of payment here. Thank you!",
  ].join("\n");
}
