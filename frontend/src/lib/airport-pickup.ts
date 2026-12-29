import type { Location } from "../types";
import type { Trip } from "./rental";

export type GeoPoint = { lat: number; lng: number };
export type PickupPin = GeoPoint & { label: string };
export const AIRPORT_ID = "5";
export const FREE_RADIUS_KM = 5;
// CAAM eAIP WBKS AD 2.2, aerodrome reference point 055403N 1180341E.
export const SANDAKAN_AIRPORT = { lat: 5 + 54 / 60 + 3 / 3600, lng: 118 + 3 / 60 + 41 / 3600 };

// Area centres for the original catalogue only. An edited meeting point takes
// priority. Never guess a point from a similar or newly entered place name.
const centres = [
  { id: "9", name: "Sandakan City Centre", address: "Central Sandakan, Sabah", lat: 5.86546, lng: 118.10803 },
  { id: "10", name: "Bandar Indah", address: "Bandar Indah, Sandakan, Sabah", lat: 5.8539411, lng: 118.072698 },
  { id: "11", name: "Harbour Mall Sandakan", address: "Harbour Mall Sandakan, Sandakan, Sabah", lat: 5.83876, lng: 118.11953 },
];

export function locationPoint(place: Location): GeoPoint | undefined {
  if (place.id === AIRPORT_ID) return place.type === "airport" ? SANDAKAN_AIRPORT : undefined;
  if (place.coordinates) return place.coordinates;
  const match = centres.find(c => c.id === place.id && c.name === place.name && c.address === place.address);
  if (match) return { lat: match.lat, lng: match.lng };
}

// Coarse regional bounds catch swapped coordinates and distant GPS readings.
// Staff still confirm road access and the exact meeting point.
export function localPoint({ lat, lng }: GeoPoint) {
  return Number.isFinite(lat) && Number.isFinite(lng) && lat >= 4 && lat <= 7.5 && lng >= 115 && lng <= 119.5;
}

export function parseCoordinates(text: string): GeoPoint | undefined {
  const match = /^(\d{1,2}(?:\.\d+)?)\s*,\s*(\d{1,3}(?:\.\d+)?)$/.exec(text.trim());
  if (!match) return;
  const point = { lat: Number(match[1]), lng: Number(match[2]) };
  if (localPoint(point)) return point;
}

export function airportDistanceKm(point: GeoPoint) {
  const radians = Math.PI / 180;
  const dLat = (point.lat - SANDAKAN_AIRPORT.lat) * radians;
  const dLng = (point.lng - SANDAKAN_AIRPORT.lng) * radians;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(SANDAKAN_AIRPORT.lat * radians)
    * Math.cos(point.lat * radians) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371.0088 * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function feeForPoint(point: GeoPoint, rate?: number) {
  // Tolerance for floating point arithmetic at exactly 5 km (one micrometre).
  return airportDistanceKm(point) <= FREE_RADIUS_KM + 1e-9 ? 0 : rate;
}

export function formatDistance(point: GeoPoint) {
  const distance = airportDistanceKm(point);
  if (distance < 1) return Math.round(distance * 1000) + " m";
  if (distance.toFixed(1) === "5.0" && distance > FREE_RADIUS_KM + 1e-9) return ">5 km";
  return distance.toFixed(1) + " km";
}

export function googleMapsUrl(point: GeoPoint) {
  return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(point.lat + "," + point.lng);
}

// Only derive public rates when reading settings. Keep fixed prices intact in
// the database for unmapped stops and when the airport rule is disabled.
export function airportLocation(place: Location, rate?: number): Location {
  const coordinates = locationPoint(place);
  if (!coordinates) return place;
  const fee = feeForPoint(coordinates, rate);
  return {
    ...place, coordinates,
    ...(place.id === AIRPORT_ID && { airportPickupFee: rate }),
    ...(rate !== undefined && { pickupFee: fee, returnFee: fee }),
  };
}

export function samePickupPin(a?: PickupPin, b?: PickupPin) {
  return a?.lat === b?.lat && a?.lng === b?.lng && a?.label === b?.label;
}

export function pickupName(trip: Trip, locations: Location[]) {
  return trip.pickupPin?.label ?? locations.find(item => item.id === trip.pickup)?.name ?? "Select a location";
}

export function returnName(trip: Trip, locations: Location[]) {
  return trip.returnPin?.label ?? locations.find(item => item.id === trip.return)?.name ?? "Select a location";
}

export function pinError(pin: PickupPin, place: Location, label: string): string | null {
  if (place.id !== AIRPORT_ID || place.type !== "airport" || !localPoint(pin)) return "Choose a " + label + " point in the Sandakan area.";
  if (typeof pin.label !== "string" || pin.label.trim().length < 2 || pin.label.length > 90 ||
      /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(pin.label)) return "Enter a short address or landmark for " + label + ".";
  if (feeForPoint(pin, place.airportPickupFee) === undefined)
    return "Map " + label + " beyond 5 km is unavailable. Choose a listed location or a closer point.";
  return null;
}
