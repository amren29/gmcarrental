import type { Location } from "@/types";
import { isOpen } from "@/lib/rental";
import { formatCurrency } from "@/lib/utils";

// Keep the actual option text to the name for native pickers, the closed
// control and keyboard type-ahead. The expanded menu adds the trip details.
export function LocationOptions({ places, pickup, at }: { places: Location[]; pickup: boolean; at?: string }) {
  const feeKey = pickup ? "pickupFee" : "returnFee";
  const hasFees = places.some(place => (place[feeKey] ?? 0) > 0);
  return places.map(place => {
    const fee = place[feeKey] ?? 0;
    const hours = place.operatingHours.toLowerCase().replace(/\s*[-–]\s*/, " – ");
    const closed = !!at && !isOpen(place, at);
    const charge = fee ? formatCurrency(fee) + " fee" : "No fee";
    const detail = closed ? "Closed at this time · " + hours : hours + (hasFees ? " · " + charge : "");
    return <option key={place.id} value={place.id} disabled={closed} data-stop={place.type} data-detail={detail} title={detail}>
      {place.name}
    </option>;
  });
}
