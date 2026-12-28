import { getUnavailableVehicleIds } from "./server/availability";
import { validateTrip, supportsTrip, type Trip } from "./rental";
import type { Vehicle, Location } from "../types";

export async function checkTrip(trip: Trip, vehicle?: Vehicle, locations?: Location[]) {
  const invalid = validateTrip(trip, new Date(), false, locations);
  let unavailable: string[] = [];
  if (invalid) return { error: invalid, unavailable, offline: false };
  if (vehicle && !supportsTrip(vehicle, trip)) {
    return { error: "This car does not serve both locations. Change your trip or choose a different car.", unavailable, offline: false };
  }
  try {
    unavailable = await getUnavailableVehicleIds(trip);
  } catch {
    return { error: "We can’t check availability right now. You can browse cars and estimates, but requests are temporarily unavailable.", unavailable, offline: true };
  }
  const error = vehicle && unavailable.includes(vehicle.id) ? "This car is booked for those dates. Choose another car or change your trip." : null;
  return { error, unavailable, offline: false };
}
