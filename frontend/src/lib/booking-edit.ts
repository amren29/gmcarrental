import { dayLabel, timeLabel } from "./format-trip";
import { formatCurrency } from "./utils";
import type { FleetCar } from "./fleet-fields";
import type { estimate, Trip } from "./rental";

export type EditBooking = {
  reference: string;
  version: string;
  status: "pending" | "confirmed" | "active";
  name: string;
  vehicleId: string;
  vehicleName: string;
  pickupLocation: string;
  returnLocation: string;
  pickupHours?: string;
  returnHours?: string;
  trip: Trip;
  destination?: string;
  purpose?: string;
  outsideSandakan?: boolean;
  extras: string[];
  quote: ReturnType<typeof estimate>;
};

export type EditData = { booking: EditBooking; cars: FleetCar[]; canReduce?: boolean };
export type EditPreview = { unavailable: string[]; quote: EditBooking["quote"] | null };

// Nothing is sent automatically. Keep internal notes and contact information out of the text.
type BookingSummary = Pick<EditBooking,
  "trip" | "quote" | "reference" | "vehicleName" | "pickupLocation" | "returnLocation" | "extras"
>;

export function confirmationText(item: BookingSummary & { status: string }) {
  return [
    item.status === "active" ? "Your GM Car Rental return time is confirmed." : "Your GM Car Rental booking is confirmed.",
    ...bookingSummaryLines(item),
  ].join("\n");
}

export function bookingSummaryLines(item: BookingSummary) {
  const { trip, quote } = item;
  return [
    item.reference + " · " + item.vehicleName,
    "Pick-up · " + dayLabel(trip.pickupDate) + " at " + timeLabel(trip.pickupTime) + " · " + item.pickupLocation,
    "Return · " + dayLabel(trip.returnDate) + " at " + timeLabel(trip.returnTime) + " · " + item.returnLocation,
    "All times are local to Sabah.",
    ...(item.extras.length ? ["Extras · " + item.extras.join(", ")] : []),
    ...(quote.pickupFee ? ["Pick-up fee · " + formatCurrency(quote.pickupFee)] : []),
    ...(quote.returnFee ? ["Return fee · " + formatCurrency(quote.returnFee)] : []),
    ...(quote.outsideFee ? ["Outside Sandakan · " + formatCurrency(quote.outsideFee)] : []),
    "Rental total · " + formatCurrency(quote.total),
    "Separate deposit · " + formatCurrency(quote.deposit),
  ];
}
