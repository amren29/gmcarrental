import { rentalCost } from "../rental";
import type { StaffRequest } from "./requests";

// Same-car edits only. The old and new catalogue prices must come from the
// same rate table. Subtracting today's cost of removed days from a historical
// quote can erase the entire rental after a rate increase.
export function revisedRental(
  car: Parameters<typeof rentalCost>[0],
  booking: Pick<StaffRequest, "quote" | "agreedRental">,
  days: number,
  catalogue: number,
) {
  const { quote: previous, agreedRental } = booking;
  if (!agreedRental && (days < previous.days || previous.rental === 0)) return catalogue;
  if (days === previous.days) return previous.rental;

  const originalAtCurrentRates = rentalCost(car, previous.days);
  const difference = catalogue - originalAtCurrentRates;
  if (days > previous.days && previous.rental + difference > 0) return previous.rental + difference;

  // For a shorter agreed rental, preserve its negotiated share of the
  // catalogue price. A cheaper weekly/monthly package on extension can
  // also reduce the price. Never make a paid rental free through rounding.
  if (previous.rental === 0) return 0;
  const share = Math.min(1, catalogue / originalAtCurrentRates);
  return Math.max(1, Math.round(previous.rental * share));
}
