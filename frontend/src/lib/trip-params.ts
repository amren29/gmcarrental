import type { Location } from "../types";
import { readTrip } from "./rental";

export type Query = Record<string, string | string[] | undefined>;

export function tripFromQuery(query: Query, locations?: Location[]) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (typeof value === "string") params.set(key, value);
    else if (Array.isArray(value)) params.set(key, "");
  }
  return readTrip(params, new Date(), locations);
}
