import { areaError, requiresOutside } from "../travel-area";
import { samePickupPin } from "../airport-pickup";
import { randomUUID } from "node:crypto";
import type { Client } from "@libsql/client";
import { z } from "zod";
import type { EditBooking, EditData, EditPreview } from "../booking-edit";
import { OUTSIDE_DAILY_FEE, rentalCost, rentalDays, supportsTrip, validateTrip } from "../rental";
import { busyPeriods, getUnavailableVehicleIds, malaysiaNow, tripRange } from "./availability";
import { getCar, listFleet } from "./fleet";
import { LOCATIONS } from "../catalogue";
import { checkAgreedAmounts, manualSchema, referenceSchema, RequestError, type StaffRequest } from "./requests";
import { digest } from "./security";
import { revisedRental } from "./revised-rental";

const editSchema = manualSchema.pick({
  vehicleId: true, revision: true, trip: true, rentalOverride: true, depositOverride: true,
}).extend({
  reference: referenceSchema, version: z.string().regex(/^[a-f0-9]{64}$/),
  outsideSandakan: z.boolean().optional(),
  destination: manualSchema.shape.destination.or(z.literal("")),
  purpose: manualSchema.shape.purpose.or(z.literal("")),
});

function version(reference: string, status: string, updated: string, editId?: string) {
  return digest(JSON.stringify([reference, status, updated, editId])).toString("hex");
}

async function loadBooking(db: Client, reference: string) {
  const { rows: [row] } = await db.execute({
    sql: `SELECT r.reference, r.updated_at, r.status, r.details, r.vehicle_id, h.out_at, h.in_at
          FROM rental_requests r LEFT JOIN rental_handovers h ON h.reference = r.reference
          WHERE r.reference = ?`,
    args: [reference],
  });
  if (!row) throw new RequestError(404, "Booking not found.");
  if (row.in_at || (row.status !== "pending" && row.status !== "confirmed")) {
    throw new RequestError(409, "This booking is closed and can no longer be edited.");
  }
  const updated = String(row.updated_at);
  const raw = String(row.details);
  const details: Pick<StaffRequest, "name" | "trip" | "vehicleName" | "pickupLocation" | "returnLocation" |
    "pickupHours" | "returnHours" | "destination" | "purpose" | "outsideSandakan" |
    "proposedTrip" | "changeOutcome" | "extras" | "quote" | "agreedRental" | "agreedDeposit"> & { editId?: string } = JSON.parse(raw);
  const status = row.out_at ? "active" : row.status;
  // Only the fields needed for the editor leave the server.
  const booking: EditBooking = {
    reference, status, version: version(reference, status, updated, details.editId),
    name: details.name, vehicleId: String(row.vehicle_id), vehicleName: details.vehicleName,
    trip: details.trip, pickupLocation: details.pickupLocation, returnLocation: details.returnLocation,
    // Before configurable stops there were only four fixed IDs, with the same
    // opening hours as the initial catalogue. Keep their original names above.
    pickupHours: details.pickupHours ?? LOCATIONS.find(stop => stop.id === details.trip.pickup)?.operatingHours,
    returnHours: details.returnHours ?? LOCATIONS.find(stop => stop.id === details.trip.return)?.operatingHours,
    destination: details.destination, purpose: details.purpose, outsideSandakan: details.outsideSandakan,
    extras: details.extras, quote: details.quote,
  };
  return { booking, raw, details, updated, storedStatus: row.status };
}

export async function readEdit(db: Client, reference: string): Promise<EditData> {
  const parsed = referenceSchema.safeParse(reference);
  if (!parsed.success) throw new RequestError(400, "Choose a valid booking.");
  const { booking } = await loadBooking(db, parsed.data);
  const cars = (await listFleet(db)).filter(car => car.id === booking.vehicleId ||
    (booking.status !== "active" && supportsTrip(car, booking.trip)));
  return { booking, cars };
}

async function checkEdit(db: Client, body: unknown, canReduce: boolean) {
  const parsed = editSchema.safeParse(body);
  if (!parsed.success) throw new RequestError(400, "Check the car, dates, travel plans and agreed amounts.");
  const data = parsed.data;
  const { trip, vehicleId } = data;
  const current = await loadBooking(db, data.reference);
  const { booking } = current;
  if (data.version !== booking.version) {
    throw new RequestError(409, "The booking has changed. Reload it before making changes.");
  }
  const active = booking.status === "active";
  const sameCar = vehicleId === booking.vehicleId;
  const [start, end] = tripRange(trip);
  const [oldStart, oldEnd] = tripRange(booking.trip);
  if (trip.pickup !== booking.trip.pickup || trip.return !== booking.trip.return ||
      !samePickupPin(trip.pickupPin, booking.trip.pickupPin) || !samePickupPin(trip.returnPin, booking.trip.returnPin)) {
    throw new RequestError(400, "Keep the original pickup and return locations.");
  }
  const journey = {
    destination: data.destination ?? booking.destination,
    purpose: data.purpose ?? booking.purpose,
    outsideSandakan: data.outsideSandakan ?? booking.outsideSandakan,
  };
  const changeOfPlan = journey.destination !== booking.destination || journey.purpose !== booking.purpose ||
    journey.outsideSandakan !== booking.outsideSandakan;
  if (active && (!sameCar || start !== oldStart || end <= oldEnd || changeOfPlan)) {
    throw new RequestError(400, "After pickup, only a later return is allowed for the same car.");
  }
  // Keep the hours agreed at booking, even after staff rename or disable a stop.
  const stops = (["pickup", "return"] as const).map(stop => {
    const id = trip[stop];
    const name = stop === "pickup" ? booking.pickupLocation : booking.returnLocation;
    const operatingHours = stop === "pickup" ? booking.pickupHours : booking.returnHours;
    if (!operatingHours) throw new RequestError(409, "The original location hours are unavailable. Check this booking.");
    return { id, name, operatingHours, type: "city" as const, address: "", city: "" };
  });
  // The pins above are locked to the stored quote. Only check dates and
  // agreed opening hours, even if the airport fee is no longer configured.
  const problem = validateTrip({ ...trip, pickupPin: undefined, returnPin: undefined }, new Date(), active, stops);
  if (problem) throw new RequestError(400, problem);
  const car = await getCar(db, vehicleId);
  if (!car || car.revision !== data.revision) {
    throw new RequestError(409, "The car listing has changed. Reload the booking to check the latest rates.");
  }
  if (!sameCar && !supportsTrip(car, trip)) {
    throw new RequestError(400, "Choose a listed car serving both locations.");
  }

  const days = rentalDays(trip);
  if (!active && !journey.outsideSandakan && requiresOutside(journey.destination)) throw new RequestError(400, areaError);
  if (journey.outsideSandakan && days < 2) {
    throw new RequestError(400, "Trips outside Sandakan require at least 2 rental days.");
  }
  const previous = booking.quote;
  const base = rentalCost(car, days);
  const suggestedRental = sameCar ? revisedRental(car, current.details, days, base) : base;
  const suggestedDeposit = sameCar ? previous.deposit : car.deposit;
  if (!active) checkAgreedAmounts(data, suggestedRental, suggestedDeposit, canReduce);
  const rental = data.rentalOverride ?? suggestedRental;
  const deposit = data.depositOverride ?? suggestedDeposit;
  const extras = Math.round(previous.extras / previous.days * days);
  const { pickupFee = 0, returnFee = 0 } = previous;
  const outsideFee = journey.outsideSandakan ? OUTSIDE_DAILY_FEE * days : 0;
  const quote = {
    days, rental, extras, deposit, total: rental + extras + pickupFee + returnFee + outsideFee,
    ...(pickupFee > 0 && { pickupFee }), ...(returnFee > 0 && { returnFee }), ...(outsideFee > 0 && { outsideFee }),
  };
  return { current, data, car, sameCar, quote, active, start, end, journey };
}

export async function previewEdit(db: Client, body: unknown, canReduce = false): Promise<EditPreview> {
  const { data, quote } = await checkEdit(db, body, canReduce);
  const unavailable = await getUnavailableVehicleIds(data.trip, db, data.reference);
  return { unavailable, quote: unavailable.includes(data.vehicleId) ? null : quote };
}

export async function saveEdit(db: Client, body: unknown, canReduce = false): Promise<{ booking: EditBooking }> {
  const { current, data, car, sameCar, quote, active, start, end, journey } = await checkEdit(db, body, canReduce);
  const { booking, details } = current;
  const { reference, vehicleId, trip } = data;
  const updated = new Date().toISOString();
  const editId = randomUUID();
  const vehicleName = sameCar ? booking.vehicleName : car.brand + " " + car.model;
  const next = {
    ...details, ...journey, editId, trip, quote, vehicleName,
    // A direct calendar correction supersedes any proposal based on the old trip.
    proposedTrip: undefined, changeDecisionId: undefined, changeOutcome: details.proposedTrip ? "replaced" : undefined,
    agreedRental: data.rentalOverride !== undefined || (sameCar && !!details.agreedRental),
    agreedDeposit: data.depositOverride !== undefined || (sameCar && !!details.agreedDeposit),
  };

  // Check all mutable assumptions in the write. IS NOT also keeps maintenance
  // periods (NULL reference) in the conflict check. Never release the old car first.
  const result = await db.execute({
    sql: `UPDATE rental_requests AS target
          SET vehicle_id = ?, starts = ?, ends = ?, details = ?, updated_at = ?
          WHERE reference = ? AND status = ? AND updated_at = ? AND details = ?
            AND ? > ${malaysiaNow}
            AND EXISTS (SELECT 1 FROM fleet_cars WHERE id = ? AND revision = ?)
            AND ${active ? "" : "NOT"} EXISTS (
              SELECT 1 FROM rental_handovers h WHERE h.reference = target.reference
              ${active ? "AND h.in_at IS NULL" : ""}
            )
            AND NOT EXISTS (
              SELECT 1 FROM (${busyPeriods}) AS other
              WHERE other.vehicle_id = ? AND other.reference IS NOT target.reference
                AND other.starts < ? AND (other.ends IS NULL OR other.ends > ?)
            )`,
    args: [vehicleId, start, end, JSON.stringify(next), updated,
      reference, current.storedStatus, current.updated, current.raw,
      active ? end : start, vehicleId, car.revision, vehicleId, end, start],
  });
  if (result.rowsAffected !== 1) {
    throw new RequestError(409, "The booking or availability changed. Reload the booking and review the dates.");
  }
  return { booking: {
    ...booking, ...journey, trip, quote, vehicleId, vehicleName, version: version(reference, booking.status, updated, editId),
  } };
}
