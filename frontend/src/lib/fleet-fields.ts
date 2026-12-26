import type { Vehicle } from "../types";

export type FleetCar = Vehicle & { revision: number };

export type FleetInput = Pick<FleetCar,
  "id" | "revision" | "brand" | "model" | "year" | "category" | "transmission" |
  "fuelType" | "seats" | "doors" | "luggage" | "airConditioning" | "unlimitedMileage" |
  "mileage" | "dailyPrice" | "weeklyPrice" | "monthlyPrice" | "deposit" |
  "description" | "features" | "images" | "pickupLocations"
> & { status: "available" | "inactive" };

export function photoSource(src: string, status: Vehicle["status"]) {
  return status === "available" ? src : src.replace(/^\/api\/fleet-photos\//, "/admin/fleet-photos/");
}
