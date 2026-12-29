import type { Location } from "@/types";
import { formatCurrency } from "@/lib/utils";

// Keep the actual option text to the name for native pickers, the closed
// control and keyboard type-ahead. The expanded menu adds the trip details.
export function LocationOptions({ places, pickup }: { places: Location[]; pickup: boolean }) {
  const feeKey = pickup ? "pickupFee" : "returnFee";
  const hasFees = places.some(place => (place[feeKey] ?? 0) > 0);
  return places.map(place => {
    const fee = place[feeKey] ?? 0;
    const hours = place.operatingHours.toLowerCase().replace(/\s*[-–]\s*/, " – ");
    const detail = hasFees ? hours + " · " + (fee ? formatCurrency(fee) + " fee" : "No fee") : hours;
    return <option key={place.id} value={place.id} data-stop={place.type} data-detail={detail} title={detail}>
      {place.name}
    </option>;
  });
}
