import { validateTrip, supportsTrip, type Trip } from "./rental";
import type { Vehicle } from "../types";

export async function checkTrip(trip: Trip, vehicle?: Vehicle) {
  const invalid = validateTrip(trip);
  const unavailable: string[] = [];
  if (invalid) return { error: invalid, unavailable, offline: false };
  if (vehicle && !supportsTrip(vehicle, trip)) {
    return { error: "This car does not serve both locations. Change your trip or choose a different car.", unavailable, offline: false };
  }
  return { error: null, unavailable, offline: false };
}
