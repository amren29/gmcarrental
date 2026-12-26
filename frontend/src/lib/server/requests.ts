import { randomBytes } from "node:crypto";
import type { Client, Row } from "@libsql/client";
import { z } from "zod";
import { ADD_ONS, LOCATIONS } from "../catalogue";
import { getCar } from "./fleet";
import { estimate, supportsTrip, validateTrip, type Trip } from "../rental";
import { busyPeriods, malaysiaNow, tripRange } from "./availability";
import { database } from "./database";
import { digest } from "./security";
import { paymentColumns } from "./payment-sql";
import { summarizePayments } from "../payments";

export class RequestError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export type Status = "pending" | "confirmed" | "declined" | "cancelled" | "active" | "returned";
export type Handover = { at: string; odometer: number; fuel: number; notes: string };
export type StaffRequest = {
  source?: string;
  agreedRental?: boolean;
  agreedDeposit?: boolean;
  reference: string;
  vehicleId: string;
  status: Status;
  createdAt: string;
  name: string;
  phone: string;
  email: string;
  notes: string;
  vehicleName: string;
  pickupLocation: string;
  returnLocation: string;
  trip: Trip;
  extras: string[];
  quote: ReturnType<typeof estimate>;
  pickup: Handover | null;
  dropoff: Handover | null;
};

// Preserve compatibility with the original rental_requests status constraint.
export const effectiveStatus = `CASE WHEN h.in_at IS NOT NULL THEN 'returned'
  WHEN h.out_at IS NOT NULL THEN 'active' ELSE r.status END`;
const requestJoin = "rental_requests r LEFT JOIN rental_handovers h ON h.reference = r.reference";
export const staffSelect = `SELECT r.reference, r.details, r.created_at, r.vehicle_id,
  ${effectiveStatus} AS status, h.out_at, h.out_km, h.out_fuel, h.out_notes,
  h.in_at, h.in_km, h.in_fuel, h.in_notes FROM ${requestJoin}`;

export function toStaffRequest(row: Row): StaffRequest {
  function handover(prefix: "out" | "in"): Handover | null {
    if (!row[prefix + "_at"]) return null;
    return {
      at: String(row[prefix + "_at"]), odometer: Number(row[prefix + "_km"]),
      fuel: Number(row[prefix + "_fuel"]), notes: String(row[prefix + "_notes"]),
    };
  }
  return {
    ...JSON.parse(String(row.details)),
    reference: row.reference, createdAt: row.created_at, vehicleId: row.vehicle_id,
    status: row.status, pickup: handover("out"), dropoff: handover("in"),
  };
}

const phoneSchema = z.string().trim().max(32).regex(/^\+?[\d ()-]+$/)
  .refine(value => /^\d{7,15}$/.test(value.replace(/\D/g, "")));
export const referenceSchema = z.string().trim().toUpperCase().regex(/^GM-[A-F0-9]{12}$/);
const requestSchema = z.strictObject({
  requestId: z.uuid(),
  name: z.string().trim().min(2).max(100).regex(/^[^\p{Cc}]+$/u),
  phone: phoneSchema,
  email: z.string().trim().max(254).pipe(z.email()).or(z.literal("")).default(""),
  notes: z.string().trim().max(1000).default(""),
  vehicleId: z.string().max(32),
  revision: z.number().int().nonnegative().optional(),
  addOnIds: z.array(z.string().max(32)).max(ADD_ONS.length),
  trip: z.strictObject({
    pickup: z.string(), return: z.string(),
    pickupDate: z.string(), pickupTime: z.string(),
    returnDate: z.string(), returnTime: z.string(),
  }),
});

export const manualSchema = z.strictObject({
  ...requestSchema.shape,
  revision: z.number().int().nonnegative(),
  source: z.enum(["WhatsApp", "Phone", "Walk-in", "Other"]),
  rentalOverride: z.number().int().min(0).max(9_999_999).optional(),
  depositOverride: z.number().int().min(0).max(999_999).optional(),
});

export async function addRequest(db: Client, body: unknown) {
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    throw new RequestError(400, "Check your name, phone number, email and trip details.");
  }
  return saveRequest(db, parsed.data);
}

// Called exclusively from the authenticated staff route. Public requests can
// never supply a source, a price override or a confirmed status.
export async function addManualBooking(db: Client, body: unknown) {
  const parsed = manualSchema.safeParse(body);
  if (!parsed.success) {
    throw new RequestError(400, "Check the customer, trip details and agreed amounts.");
  }
  return saveRequest(db, parsed.data);
}

async function saveRequest(db: Client, data: z.infer<typeof requestSchema> | z.infer<typeof manualSchema>) {
  const manual = "source" in data ? data : null;
  const { requestId, name, phone, email, notes, trip, vehicleId, addOnIds } = data;
  const invalid = validateTrip(trip);
  if (invalid) throw new RequestError(400, invalid);
  const vehicle = await getCar(db, vehicleId);
  const fingerprint = digest(JSON.stringify(data)).toString("hex");
  const changed = new RequestError(409, manual
    ? "This listing changed. Refresh the page and review the rates before confirming."
    : "This listing changed. Refresh the estimate and review the price before sending.");
  const findRequest = {
    sql: `SELECT r.reference, ${effectiveStatus} AS status, r.fingerprint FROM ${requestJoin}
          WHERE r.request_id = ?`,
    args: [requestId],
  };
  // A retry after a lost response must return the original receipt, even after a rate edit.
  if (vehicle && vehicle.revision !== (data.revision ?? 0)) {
    const { rows } = await db.execute(findRequest);
    if (rows[0]?.fingerprint === fingerprint) {
      return { reference: String(rows[0].reference), status: rows[0].status as Status };
    }
    throw changed;
  }
  if (!vehicle || !supportsTrip(vehicle, trip)) {
    throw new RequestError(400, "Choose a car offered at both locations.");
  }
  const extras = ADD_ONS.filter(item => addOnIds.includes(item.id)).map(item => item.name);
  if (extras.length !== addOnIds.length) throw new RequestError(400, "Check your selected extras.");

  // Keep a snapshot of the submitted quote even when the catalogue changes.
  const quote = estimate(vehicle, trip, addOnIds);
  if (manual) {
    quote.rental = manual.rentalOverride ?? quote.rental;
    quote.deposit = manual.depositOverride ?? quote.deposit;
    quote.total = quote.rental + quote.extras;
  }
  const details = {
    name, phone, email, notes, trip, extras,
    ...(manual && {
      source: manual.source,
      agreedRental: manual.rentalOverride !== undefined,
      agreedDeposit: manual.depositOverride !== undefined,
    }),
    vehicleName: `${vehicle.brand} ${vehicle.model}`,
    pickupLocation: LOCATIONS.find(item => item.id === trip.pickup)!.name,
    returnLocation: LOCATIONS.find(item => item.id === trip.return)!.name,
    quote,
  };
  const reference = "GM-" + randomBytes(6).toString("hex").toUpperCase();
  const [start, end] = tripRange(trip);
  const now = new Date().toISOString();
  const [, result] = await db.batch([
    {
      sql: `INSERT INTO rental_requests
              (reference, request_id, fingerprint, vehicle_id, starts, ends, details, created_at, updated_at, status)
            SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
            WHERE EXISTS (SELECT 1 FROM fleet_cars WHERE id = ? AND revision = ?)
              AND ? > ${malaysiaNow}
              AND NOT EXISTS (
              SELECT 1 FROM (${busyPeriods}) WHERE vehicle_id = ?
              AND starts < ? AND (ends IS NULL OR ends > ?)
            ) ON CONFLICT(request_id) DO NOTHING`,
      args: [reference, requestId, fingerprint, vehicleId, start, end, JSON.stringify(details),
        now, now, manual ? "confirmed" : "pending", vehicleId, vehicle.revision, start, vehicleId, end, start],
    },
    findRequest,
  ], "write");
  const saved = result.rows[0];
  if (!saved && (await getCar(db, vehicleId))?.revision !== vehicle.revision) throw changed;
  if (!saved) throw new RequestError(409, "This car is already reserved. Choose another car or different dates.");
  if (saved.fingerprint !== fingerprint) {
    throw new RequestError(409, "This request was already submitted with different details.");
  }
  return { reference: String(saved.reference), status: saved.status as Status };
}

function normalizedPhone(value: string) {
  const digits = value.replace(/\D/g, "");
  return digits.startsWith("0") ? "6" + digits : digits;
}

const statusSchema = z.strictObject({ reference: referenceSchema, phone: phoneSchema });
async function matchingRequest(db: Client, body: unknown) {
  const parsed = statusSchema.safeParse(body);
  const missing = new RequestError(404, "We could not match that reference and phone number.");
  if (!parsed.success) throw missing;
  const { reference, phone } = parsed.data;
  const { rows } = await db.execute({
    sql: `SELECT r.details, ${effectiveStatus} AS status FROM ${requestJoin} WHERE r.reference = ?`,
    args: [reference],
  });
  if (!rows.length) throw missing;
  const details: StaffRequest = JSON.parse(String(rows[0].details));
  if (normalizedPhone(details.phone) !== normalizedPhone(phone)) throw missing;
  // Explicitly select the fields customers may retrieve. No contact or staff notes.
  const { vehicleName, trip, pickupLocation, returnLocation, quote, extras } = details;
  const summary = { reference, status: rows[0].status as Status, vehicleName,
    trip, pickupLocation, returnLocation, quote, extras };
  return { summary, storedPhone: details.phone };
}

export async function lookupStatus(db: Client, body: unknown) {
  return (await matchingRequest(db, body)).summary;
}

export async function withdrawRequest(db: Client, body: unknown) {
  const { summary, storedPhone } = await matchingRequest(db, body);
  // Staff might have confirmed the booking since the customer looked it up.
  const result = await db.execute({
    sql: `UPDATE rental_requests SET status = 'cancelled', updated_at = ?
          WHERE reference = ? AND status = 'pending' AND json_extract(details, '$.phone') = ?`,
    args: [new Date().toISOString(), summary.reference, storedPhone],
  });
  if (!result.rowsAffected) throw new RequestError(409, "Only pending requests can be withdrawn. Check the latest status.");
  return { ...summary, status: "cancelled" as const };
}

export async function changeStatus(db: Client, reference: string, status: string) {
  if (!referenceSchema.safeParse(reference).success ||
      !["confirmed", "declined", "cancelled"].includes(status)) return "stale";

  const previous = status === "cancelled" ? "confirmed" : "pending";
  // Check and update in one write. Competing staff decisions cannot both win.
  const [update, current] = await db.batch([
    {
      sql: `UPDATE rental_requests AS target SET status = ?, updated_at = ?
            WHERE reference = ? AND status = ?
              AND NOT EXISTS (SELECT 1 FROM rental_handovers WHERE reference = target.reference)
              AND (? != 'confirmed' OR (
                starts > ${malaysiaNow} AND
                NOT EXISTS (
                  SELECT 1 FROM (${busyPeriods}) AS other WHERE other.vehicle_id = target.vehicle_id
                  AND other.starts < target.ends AND (other.ends IS NULL OR other.ends > target.starts)
                )
              ))`,
      args: [status, new Date().toISOString(), reference, previous, status],
    },
    {
      sql: `SELECT status, starts > ${malaysiaNow} AS upcoming
            FROM rental_requests WHERE reference = ?`,
      args: [reference],
    },
  ], "write");
  if (update.rowsAffected === 1) return "updated";
  const row = current.rows[0];
  return row?.status === "pending" && row.upcoming && status === "confirmed" ? "conflict" : "stale";
}

const handoverSchema = z.strictObject({
  odometer: z.int().min(0).max(9_999_999),
  fuel: z.int().min(0).max(100),
  notes: z.string().trim().max(1000).default(""),
  early: z.boolean().optional(),
});

export async function recordHandover(
  db: Client,
  reference: string,
  action: string,
  body: unknown,
): Promise<"updated" | "invalid" | "stale" | "conflict"> {
  const ref = referenceSchema.safeParse(reference);
  const input = handoverSchema.safeParse(body);
  if (!ref.success || !input.success || !["pickup", "return"].includes(action)) return "invalid";
  const { odometer, fuel, notes, early } = input.data;
  const now = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";

  // A physical handover starts now, even when the reservation starts later.
  // Write only if no other active rental, reservation or workshop visit can conflict.
  const write = action === "pickup" ? {
    sql: `INSERT INTO rental_handovers (reference, out_at, out_km, out_fuel, out_notes)
          SELECT r.reference, ${now}, ?, ?, ? FROM rental_requests r
          WHERE r.reference = ? AND r.status = 'confirmed' AND r.ends > ${malaysiaNow}
            AND (r.starts <= ${malaysiaNow} OR ? = 1)
            AND NOT EXISTS (
              SELECT 1 FROM (${busyPeriods}) AS busy
              WHERE busy.vehicle_id = r.vehicle_id AND busy.reference IS NOT r.reference
                AND (busy.active = 1 OR (busy.starts < r.ends AND busy.ends > ${malaysiaNow}))
            )
          ON CONFLICT(reference) DO NOTHING`,
    args: [odometer, fuel, notes, ref.data, early ? 1 : 0],
  } : {
    sql: `UPDATE rental_handovers SET in_at = ${now}, in_km = ?, in_fuel = ?, in_notes = ?
          WHERE reference = ? AND in_at IS NULL AND out_km <= ?`,
    args: [odometer, fuel, notes, ref.data, odometer],
  };

  const [result, current] = await db.batch([
    write,
    {
      sql: `SELECT ${effectiveStatus} AS status, r.starts > ${malaysiaNow} AS early,
              r.ends <= ${malaysiaNow} AS expired FROM ${requestJoin} WHERE r.reference = ?`,
      args: [ref.data],
    },
  ], "write");
  if (result.rowsAffected) return "updated";
  const row = current.rows[0];
  if (action === "return") return row?.status === "active" ? "invalid" : "stale";
  if (row?.status !== "confirmed" || row.expired) return "stale";
  return row.early && !early ? "invalid" : "conflict";
}

export async function listRequests(
  status: "all" | Status,
  page: number,
  client?: Client,
  reference = "",
) {
  const db = client ?? await database();
  const size = 20;
  const query = reference.trim().toUpperCase();
  if (query && !referenceSchema.safeParse(query).success) return { items: [], hasMore: false };
  const { rows } = await db.execute({
    sql: `SELECT r.*, ${paymentColumns} FROM (${staffSelect}) r
          WHERE (? = 'all' OR status = ?) AND (? = '' OR reference = ?)
          ORDER BY created_at DESC, reference DESC LIMIT ? OFFSET ?`,
    args: [status, status, query, query, size + 1, (page - 1) * size],
  });
  const items = rows.slice(0, size).map(row => {
    const item = toStaffRequest(row);
    const track = item.status === "confirmed" || item.status === "active" || item.status === "returned" || Number(row.entry_count) > 0;
    const payment = track ? summarizePayments(item.status, item.quote, Number(row.paid), Number(row.held)) : null;
    return { ...item, payment };
  });
  return { items, hasMore: rows.length > size };
}
