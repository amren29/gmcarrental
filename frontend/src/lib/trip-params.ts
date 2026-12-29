import type { Location } from "../types";
import { readTrip, type DraftTrip } from "./rental";

export type Query = Record<string, string | string[] | undefined>;

export function tripFromQuery(query: Query, locations?: Location[]): DraftTrip {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (typeof value === "string") params.set(key, value);
    else if (Array.isArray(value)) params.set(key, "");
  }
  const trip = readTrip(params, new Date(), locations);
  const key = params.get("pinned");
  return key && /^(?:p|r|pr)-[0-9a-f-]{36}$/.test(key) ? { ...trip, pinKey: key } : trip;
}
