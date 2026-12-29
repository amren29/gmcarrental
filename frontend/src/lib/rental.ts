import { feeForPoint, pinError, type PickupPin } from "./airport-pickup";
import type { Location, Vehicle } from "../types";
import { ADD_ONS, LOCATIONS } from "./catalogue";

export type Trip = {
  pickupPin?: PickupPin;
  returnPin?: PickupPin;
  pickup: string;
  return: string;
  pickupDate: string;
  pickupTime: string;
  returnDate: string;
  returnTime: string;
};

export const OUTSIDE_DAILY_FEE = 50;
const DAY = 86_400_000;
const MALAYSIA_OFFSET = 8 * 3_600_000;

// Malaysia uses UTC+8 year-round. Interpret all fields in that zone, even abroad.
export function malaysiaToday(now = new Date()): string {
  return new Date(now.getTime() + MALAYSIA_OFFSET).toISOString().slice(0, 10);
}

export function validDate(value: string): boolean {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(value);
}

function plusDays(date: string, days: number): string {
  const end = new Date(Date.parse(date + "T00:00:00Z") + days * DAY);
  return Number.isFinite(end.valueOf()) && end.getUTCFullYear() <= 9999 ? end.toISOString().slice(0, 10) : "";
}

// Add days to the promised return, including when a rental is overdue.
export function extendReturnDate(returnDate: string, days: number) {
  return validDate(returnDate) && Number.isSafeInteger(days) && days > 0 ? plusDays(returnDate, days) : "";
}

export function withDuration(trip: Trip, days: number): Trip {
  const returnDate = extendReturnDate(trip.pickupDate, days);
  return { ...trip, returnDate, returnTime: trip.pickupTime };
}

// Shift by whole calendar dates. A 30-minute overlap into the next billable day
// must not accumulate every time a renter changes their pickup date.
export function movePickup(trip: Trip, pickupDate: string): Trip {
  const next = { ...trip, pickupDate };
  if (!validDate(pickupDate)) return next;
  const remaining = timestamp(trip.returnDate, trip.returnTime) - timestamp(pickupDate, trip.pickupTime);
  if (remaining > 0) return next;
  const delta = (Date.parse(trip.returnDate) - Date.parse(trip.pickupDate)) / DAY;
  const gap = Number.isSafeInteger(delta) && delta >= 0 && rentalDays(trip) ? delta : 1;
  return { ...next, returnDate: plusDays(pickupDate, gap) };
}

function defaultTime(place?: Location) {
  if (!place || isOpen(place, "10:00")) return "10:00";
  return TIME_SLOTS.find(slot => isOpen(place, slot)) ?? "10:00";
}

export function defaultTrip(now = new Date(), locations = LOCATIONS): Trip {
  const today = malaysiaToday(now);
  const first = locations.find(place => place.active !== false);
  const pickup = first?.id ?? "";
  const time = defaultTime(first);
  return {
    pickup, return: pickup,
    pickupDate: plusDays(today, 1), pickupTime: time,
    returnDate: plusDays(today, 4), returnTime: time,
  };
}

// Original links used the branch name instead of its ID.
function locationId(value: string, locations: Location[]): string {
  const name = value.trim().toLowerCase();
  return locations.find(l => l.name.toLowerCase() === name ||
    l.name.replace(/ \(SDK\)$/, "").toLowerCase() === name)?.id ?? value;
}

export function readTrip(params: URLSearchParams, now = new Date(), locations = LOCATIONS): Trip {
  const defaults = defaultTrip(now, locations);
  const pickup = locationId(params.get("pickup") ?? defaults.pickup, locations);
  const dropOff = locationId(params.get("return") ?? pickup, locations);
  const stopTime = (id: string) => defaultTime(locations.find(l => l.id === id && l.active !== false));
  const pickupDate = params.get("pickupDate") ?? defaults.pickupDate;
  return {
    pickup,
    return: dropOff,
    pickupDate,
    pickupTime: params.get("pickupTime") ?? stopTime(pickup),
    returnDate: params.get("returnDate") ?? (validDate(pickupDate) ? plusDays(pickupDate, 3) : defaults.returnDate),
    returnTime: params.get("returnTime") ?? stopTime(dropOff),
  };
}

// Public navigation only. Never attach this transient key to a booking.
export type DraftTrip = Trip & { pinKey?: string };

export function tripQuery(trip: DraftTrip): string {
  const { pickup, return: dropOff, pickupDate, pickupTime, returnDate, returnTime } = trip;
  const query = new URLSearchParams({ pickup, return: dropOff, pickupDate, pickupTime, returnDate, returnTime });
  if (trip.pinKey) query.set("pinned", trip.pinKey);
  return query.toString();
}

function timestamp(date: string, time: string): number {
  if (!validDate(date) || typeof time !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return NaN;
  return Date.parse(`${date}T${time}:00+08:00`);
}

export const TIME_SLOTS = Array.from({ length: 48 }, (_, index) =>
  String(Math.floor(index / 2)).padStart(2, "0") + (index % 2 ? ":30" : ":00"));

export function isOpen(location: Location, time: string): boolean {
  if (location.operatingHours === "24 hours") return true;
  const [start, end] = location.operatingHours.split(/\s*[-–]\s*/).map(value => {
    const match = /^(\d{1,2}):(\d{2}) (AM|PM)$/i.exec(value);
    if (!match) return NaN;
    const hour = Number(match[1]) % 12 + (match[3].toUpperCase() === "PM" ? 12 : 0);
    return hour * 60 + Number(match[2]);
  });
  const [hours, minutes] = time.split(":").map(Number);
  const minute = hours * 60 + minutes;
  return start <= minute && minute <= (end === 0 ? 1440 : end);
}

export function validateTrip(trip: Trip, now = new Date(), inProgress = false, locations = LOCATIONS): string | null {
  const pickup = locations.find(l => l.active !== false && l.id === trip.pickup);
  const dropOff = locations.find(l => l.active !== false && l.id === trip.return);
  if (!pickup) return "Choose a pickup location from the list.";
  if (!dropOff) return "Choose a return location from the list.";
  const invalidPin = (trip.pickupPin && pinError(trip.pickupPin, pickup, "pickup"))
    || (trip.returnPin && pinError(trip.returnPin, dropOff, "drop-off"));
  if (invalidPin) return invalidPin;
  const start = timestamp(trip.pickupDate, trip.pickupTime);
  const end = timestamp(trip.returnDate, trip.returnTime);
  if (!Number.isFinite(start)) return "Choose a valid pickup date and time.";
  if (!Number.isFinite(end)) return "Choose a valid return date and time.";
  if (!inProgress && start <= now.getTime()) return "Choose a pickup time in the future (Malaysia time).";
  if (inProgress && end <= now.getTime()) return "Choose a future return time (Malaysia time).";
  if (end <= start) return "Return must be after pickup. Check both dates and times.";
  if (!isOpen(pickup, trip.pickupTime)) return `Pickup hours at ${pickup.name} are ${pickup.operatingHours}.`;
  if (!isOpen(dropOff, trip.returnTime)) return `Return hours at ${dropOff.name} are ${dropOff.operatingHours}.`;
  return null;
}

export function supportsTrip(vehicle: Vehicle, trip: Trip): boolean {
  return vehicle.status === "available" &&
    vehicle.pickupLocations.includes(trip.pickup) &&
    vehicle.pickupLocations.includes(trip.return);
}

export function rentalDays(trip: Trip): number {
  const duration = timestamp(trip.returnDate, trip.returnTime) - timestamp(trip.pickupDate, trip.pickupTime);
  return duration > 0 ? Math.ceil(duration / DAY) : 0;
}

export function rentalCost(vehicle: Pick<Vehicle, "dailyPrice" | "weeklyPrice" | "monthlyPrice">, days: number) {
  const { dailyPrice, weeklyPrice, monthlyPrice } = vehicle;
  const week = Math.min(weeklyPrice, 7 * dailyPrice);
  let rental = days * dailyPrice;
  // Five weeks may cost less than one 30-day month and five days.
  for (let months = 0; months * 30 <= days; months++) {
    const remaining = days - months * 30;
    const amount = months * monthlyPrice + Math.floor(remaining / 7) * week + (remaining % 7) * dailyPrice;
    rental = Math.min(rental, amount);
  }
  return rental;
}

export function locationFees(trip: Trip, locations: Location[]) {
  const pickup = locations.find(place => place.id === trip.pickup);
  const dropOff = locations.find(place => place.id === trip.return);
  const pickupFee = (trip.pickupPin ? feeForPoint(trip.pickupPin, pickup?.airportPickupFee) : pickup?.pickupFee) ?? 0;
  const returnFee = (trip.returnPin ? feeForPoint(trip.returnPin, dropOff?.airportPickupFee) : dropOff?.returnFee) ?? 0;
  return { pickupFee, returnFee };
}

export function estimate(vehicle: Vehicle, trip: Trip, addOnIds: string[] = [], locations = LOCATIONS, outsideSandakan = false) {
  const days = rentalDays(trip);
  const rental = rentalCost(vehicle, days);
  const { deposit } = vehicle;
  const extras = ADD_ONS.filter(item => addOnIds.includes(item.id))
    .reduce((total, item) => total + item.pricePerDay * days, 0);
  const { pickupFee, returnFee } = locationFees(trip, locations);
  const outsideFee = outsideSandakan ? OUTSIDE_DAILY_FEE * days : 0;
  return {
    days, rental, extras, total: rental + extras + pickupFee + returnFee + outsideFee, deposit,
    ...(pickupFee > 0 && { pickupFee }), ...(returnFee > 0 && { returnFee }),
    ...(outsideFee > 0 && { outsideFee }),
  };
}
