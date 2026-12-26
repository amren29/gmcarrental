import { randomBytes } from "node:crypto";
import type { Client } from "@libsql/client";
import { z } from "zod";
import { ADD_ONS, LOCATIONS, VEHICLES } from "../catalogue";
import { estimate, supportsTrip, validateTrip, type Trip } from "../rental";
import { tripRange } from "./availability";
import { database } from "./database";
import { digest } from "./security";

export class RequestError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

type Status = "pending" | "confirmed" | "declined" | "cancelled";
export type StaffRequest = {
  reference: string;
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
};

const phoneSchema = z.string().trim().max(32).regex(/^\+?[\d ()-]+$/)
  .refine(value => /^\d{7,15}$/.test(value.replace(/\D/g, "")));
const referenceSchema = z.string().trim().toUpperCase().regex(/^GM-[A-F0-9]{12}$/);
const requestSchema = z.strictObject({
  requestId: z.uuid(),
  name: z.string().trim().min(2).max(100).regex(/^[^\p{Cc}]+$/u),
  phone: phoneSchema,
  email: z.string().trim().max(254).pipe(z.email()).or(z.literal("")).default(""),
  notes: z.string().trim().max(1000).default(""),
  vehicleId: z.string().max(32),
  addOnIds: z.array(z.string().max(32)).max(ADD_ONS.length),
  trip: z.strictObject({
    pickup: z.string(), return: z.string(),
    pickupDate: z.string(), pickupTime: z.string(),
    returnDate: z.string(), returnTime: z.string(),
  }),
});

export async function addRequest(db: Client, body: unknown) {
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    throw new RequestError(400, "Check your name, phone number, email and trip details.");
  }
  const { requestId, name, phone, email, notes, trip, vehicleId, addOnIds } = parsed.data;
  const invalid = validateTrip(trip);
  if (invalid) throw new RequestError(400, invalid);
  const vehicle = VEHICLES.find(item => item.id === vehicleId);
  if (!vehicle || !supportsTrip(vehicle, trip)) {
    throw new RequestError(400, "Choose a car offered at both locations.");
  }
  const extras = ADD_ONS.filter(item => addOnIds.includes(item.id)).map(item => item.name);
  if (extras.length !== addOnIds.length) throw new RequestError(400, "Check your selected extras.");

  // Keep a snapshot of the submitted quote even when the catalogue changes.
  const details = {
    name, phone, email, notes, trip, extras,
    vehicleName: `${vehicle.brand} ${vehicle.model}`,
    pickupLocation: LOCATIONS.find(item => item.id === trip.pickup)!.name,
    returnLocation: LOCATIONS.find(item => item.id === trip.return)!.name,
    quote: estimate(vehicle, trip, addOnIds),
  };
  const fingerprint = digest(JSON.stringify(parsed.data)).toString("hex");
  const reference = "GM-" + randomBytes(6).toString("hex").toUpperCase();
  const [start, end] = tripRange(trip);
  const now = new Date().toISOString();
  const [, result] = await db.batch([
    {
      sql: `INSERT INTO rental_requests
              (reference, request_id, fingerprint, vehicle_id, starts, ends, details, created_at, updated_at)
            SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?
            WHERE NOT EXISTS (
              SELECT 1 FROM rental_requests WHERE vehicle_id = ?
              AND status = 'confirmed' AND starts < ? AND ends > ?
            ) ON CONFLICT(request_id) DO NOTHING`,
      args: [reference, requestId, fingerprint, vehicleId, start, end, JSON.stringify(details),
        now, now, vehicleId, end, start],
    },
    {
      sql: "SELECT reference, status, fingerprint FROM rental_requests WHERE request_id = ?",
      args: [requestId],
    },
  ], "write");
  const saved = result.rows[0];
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
export async function lookupStatus(db: Client, body: unknown) {
  const parsed = statusSchema.safeParse(body);
  const missing = new RequestError(404, "We could not match that reference and phone number.");
  if (!parsed.success) throw missing;
  const { reference, phone } = parsed.data;
  const { rows } = await db.execute({
    sql: "SELECT status, json_extract(details, '$.phone') AS phone FROM rental_requests WHERE reference = ?",
    args: [reference],
  });
  if (!rows.length || normalizedPhone(String(rows[0].phone)) !== normalizedPhone(phone)) throw missing;
  return { reference, status: rows[0].status as Status };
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
              AND (? != 'confirmed' OR (
                starts > strftime('%Y-%m-%dT%H:%M', 'now', '+8 hours') AND
                NOT EXISTS (
                  SELECT 1 FROM rental_requests AS other
                  WHERE other.vehicle_id = target.vehicle_id AND other.status = 'confirmed'
                  AND other.starts < target.ends AND other.ends > target.starts
                )
              ))`,
      args: [status, new Date().toISOString(), reference, previous, status],
    },
    {
      sql: `SELECT status, starts > strftime('%Y-%m-%dT%H:%M', 'now', '+8 hours') AS upcoming
            FROM rental_requests WHERE reference = ?`,
      args: [reference],
    },
  ], "write");
  if (update.rowsAffected === 1) return "updated";
  const row = current.rows[0];
  return row?.status === "pending" && row.upcoming && status === "confirmed" ? "conflict" : "stale";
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
    sql: `SELECT reference, status, details, created_at FROM rental_requests
          WHERE (? = 'all' OR status = ?) AND (? = '' OR reference = ?)
          ORDER BY created_at DESC, reference DESC LIMIT ? OFFSET ?`,
    args: [status, status, query, query, size + 1, (page - 1) * size],
  });
  const items: StaffRequest[] = rows.slice(0, size).map(row => ({
    ...JSON.parse(String(row.details)),
    reference: row.reference, createdAt: row.created_at, status: row.status,
  }));
  return { items, hasMore: rows.length > size };
}
