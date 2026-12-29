import { pickupName, returnName } from "./airport-pickup";
import { LOCATIONS } from "./catalogue";
import type { Trip } from "./rental";
import type { VehicleCategory } from "../types";

export const categories: Record<VehicleCategory, string> = {
  mini: "Compact", economy: "Economy", suv: "SUV", sedan: "Sedan", mpv: "MPV", luxury: "Luxury", van: "4×4",
};

export function locationName(id: string, locations = LOCATIONS) {
  return locations.find(item => item.id === id)?.name ?? "Select a location";
}

export function dayLabel(date: string) {
  const d = new Date(date + "T00:00:00Z");
  return Number.isFinite(d.getTime())
    ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })
    : "Select date";
}

export function timeLabel(time: string) {
  if (!/^\d\d:\d\d$/.test(time)) return "Time";
  const [h, m] = time.split(":");
  return (Number(h) % 12 || 12) + ":" + m + (Number(h) < 12 ? " am" : " pm");
}

export function tripLines(trip: Trip, locations = LOCATIONS) {
  return [
    { label: "Pick-up", place: pickupName(trip, locations), date: dayLabel(trip.pickupDate), time: timeLabel(trip.pickupTime) },
    { label: "Drop-off", place: returnName(trip, locations), date: dayLabel(trip.returnDate), time: timeLabel(trip.returnTime) },
  ];
}
