import { randomUUID } from "node:crypto";
import type { Client } from "@libsql/client";
import { z } from "zod";
import type { EditBooking, EditData, EditPreview } from "../booking-edit";
import { rentalCost, rentalDays, supportsTrip, validateTrip } from "../rental";
import { busyPeriods, getUnavailableVehicleIds, malaysiaNow, tripRange } from "./availability";
import { getCar, listFleet } from "./fleet";
import { manualSchema, referenceSchema, RequestError, type StaffRequest } from "./requests";
import { digest } from "./security";

const editSchema = manualSchema.pick({
  vehicleId: true, revision: true, trip: true, rentalOverride: true, depositOverride: true,
}).extend({ reference: referenceSchema, version: z.string().regex(/^[a-f0-9]{64}$/) });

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
    "extras" | "quote" | "agreedRental" | "agreedDeposit"> & { editId?: string } = JSON.parse(raw);
  const status = row.out_at ? "active" : row.status;
  // Only the fields needed for the editor leave the server.
  const booking: EditBooking = {
    reference, status, version: version(reference, status, updated, details.editId),
    name: details.name, vehicleId: String(row.vehicle_id), vehicleName: details.vehicleName,
    trip: details.trip, pickupLocation: details.pickupLocation, returnLocation: details.returnLocation,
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

async function checkEdit(db: Client, body: unknown) {
  const parsed = editSchema.safeParse(body);
  if (!parsed.success) throw new RequestError(400, "Check the car, dates and agreed amounts.");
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
  if (trip.pickup !== booking.trip.pickup || trip.return !== booking.trip.return) {
    throw new RequestError(400, "Keep the original pickup and return locations.");
  }
  if (active && (!sameCar || start !== oldStart || end <= oldEnd)) {
    throw new RequestError(400, "After pickup, only a later return is allowed for the same car.");
  }
  const problem = validateTrip(trip, new Date(), active);
  if (problem) throw new RequestError(400, problem);
  const car = await getCar(db, vehicleId);
  if (!car || car.revision !== data.revision) {
    throw new RequestError(409, "The car listing has changed. Reload the booking to check the latest rates.");
  }
  if (!sameCar && !supportsTrip(car, trip)) {
    throw new RequestError(400, "Choose a listed car serving both locations.");
  }

  // Retain any original agreement. Only price the difference in duration at current rates.
  const days = rentalDays(trip);
  const previous = booking.quote;
  const base = rentalCost(car, days);
  const rental = data.rentalOverride ?? (sameCar
    ? Math.max(0, previous.rental + base - rentalCost(car, previous.days)) : base);
  const deposit = data.depositOverride ?? (sameCar ? previous.deposit : car.deposit);
  const extras = Math.round(previous.extras / previous.days * days);
  const quote = { days, rental, extras, total: rental + extras, deposit };
  return { current, data, car, sameCar, quote, active, start, end };
}

export async function previewEdit(db: Client, body: unknown): Promise<EditPreview> {
  const { data, quote } = await checkEdit(db, body);
  const unavailable = await getUnavailableVehicleIds(data.trip, db, data.reference);
  return { unavailable, quote: unavailable.includes(data.vehicleId) ? null : quote };
}

export async function saveEdit(db: Client, body: unknown): Promise<{ booking: EditBooking }> {
  const { current, data, car, sameCar, quote, active, start, end } = await checkEdit(db, body);
  const { booking, details } = current;
  const { reference, vehicleId, trip } = data;
  const updated = new Date().toISOString();
  const editId = randomUUID();
  const vehicleName = sameCar ? booking.vehicleName : car.brand + " " + car.model;
  const next = {
    ...details, editId, trip, quote, vehicleName,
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
    ...booking, trip, quote, vehicleId, vehicleName, version: version(reference, booking.status, updated, editId),
  } };
}
