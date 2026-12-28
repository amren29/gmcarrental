import type { Location } from "../types";
import type { estimate, Trip } from "./rental";

export type TripOptions = {
  reference: string;
  status: "pending" | "confirmed";
  version: string;
  trip: Trip;
  vehicleId: string;
  locations: Location[];
  cars: { id: string; name: string; pickupLocations: string[] }[];
  destination: string;
  outsideSandakan: boolean;
};

export type TripReview = {
  reviewId: string;
  quote: ReturnType<typeof estimate>;
  vehicleName: string;
  pickupLocation: string;
  returnLocation: string;
};

export type PublicTripChange = Omit<TripReview, "reviewId"> & {
  trip: Trip;
  destination: string;
  outsideSandakan: boolean;
};

export type ProposedTrip = PublicTripChange & {
  id: string;
  requestedAt: string;
  vehicleId: string;
  carRevision: number;
  settingsRevision: number;
  pickupHours: string;
  returnHours: string;
};
