import { areaError, requiresOutside, validAreaQuote } from "../travel-area";
import { randomBytes } from "node:crypto";
import type { Client, Row, Transaction } from "@libsql/client";
import { z } from "zod";
import { normalizedPhone, validBookingPhone } from "../booking-phone";
import { pickupName, returnName } from "../airport-pickup";
import { ADD_ONS } from "../catalogue";
import type { ProposedTrip } from "../customer-trip";
import { activeSettings, getSettings } from "./locations";
import { getCar } from "./fleet";
import { estimate, rentalDays, supportsTrip, validateTrip, type Trip } from "../rental";
import { busyPeriods, malaysiaNow, tripRange } from "./availability";
import { cancellationCutoff } from "./cancellation-policy";
import { database } from "./database";
import { digest, sessionUser } from "./security";
import { hasPaymentSlip, paymentColumns, paymentRevision, pickupBalances } from "./payment-sql";
import { summarizePayments } from "../payments";

export class RequestError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export type Status = "pending" | "confirmed" | "declined" | "cancelled" | "active" | "returned";
export type Handover = {
  at: string; odometer: number; fuel: number; notes: string;
  override?: { name: string; username: string; reason: string; balance: number; depositDue: number };
};
export type StaffRequest = {
  source?: string;
  customerEditId?: string;
  proposedTrip?: ProposedTrip;
  changeDecisionId?: string;
  changeOutcome?: "approved" | "declined" | "replaced";
  destination?: string;
  purpose?: string;
  outsideSandakan?: boolean;
  pickupHours?: string;
  returnHours?: string;
  termsAcceptedAt?: string;
  termsVersion?: string;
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
export const staffSelect = `SELECT r.reference, r.details, r.created_at, r.vehicle_id, r.updated_at,
  ${effectiveStatus} AS status, h.out_at, h.out_km, h.out_fuel, h.out_notes,
  h.in_at, h.in_km, h.in_fuel, h.in_notes FROM ${requestJoin}`;

export function toStaffRequest(row: Row): StaffRequest {
  function handover(prefix: "out" | "in"): Handover | null {
    if (!row[prefix + "_at"]) return null;
    return {
      at: String(row[prefix + "_at"]), odometer: Number(row[prefix + "_km"]),
      fuel: Number(row[prefix + "_fuel"]), notes: String(row[prefix + "_notes"]),
      ...(prefix === "out" && row.override_reason != null ? { override: {
        name: String(row.override_name), username: String(row.override_username), reason: String(row.override_reason),
        balance: Number(row.override_balance), depositDue: Number(row.override_deposit_due),
      } } : {}),
    };
  }
  return {
    ...JSON.parse(String(row.details)),
    reference: row.reference, createdAt: row.created_at, vehicleId: row.vehicle_id,
    status: row.status, pickup: handover("out"), dropoff: handover("in"),
  };
}

const phoneSchema = z.string().trim().refine(validBookingPhone);
export const referenceSchema = z.string().trim().toUpperCase().regex(/^GM-[A-F0-9]{12}$/);
const journeyText = z.string().trim().min(2).max(120).regex(/^[^\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+$/u);
const pinSchema = z.strictObject({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  label: journeyText.max(90),
});
const commonSchema = z.strictObject({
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
    pickupPin: pinSchema.optional(), returnPin: pinSchema.optional(),
    pickupDate: z.string(), pickupTime: z.string(),
    returnDate: z.string(), returnTime: z.string(),
  }),
});

const requestSchema = z.strictObject({
  ...commonSchema.shape,
  email: z.string().trim().max(254).pipe(z.email()),
  addOnIds: z.array(z.string()).max(0).default([]),
  destination: journeyText,
  purpose: journeyText,
  outsideSandakan: z.boolean(),
  termsAccepted: z.literal(true),
  settingsRevision: z.number().int().nonnegative(),
});

export const manualSchema = z.strictObject({
  ...commonSchema.shape,
  destination: journeyText.optional(),
  purpose: journeyText.optional(),
  outsideSandakan: z.boolean().optional(),
  settingsRevision: z.number().int().nonnegative().optional(),
  revision: z.number().int().nonnegative(),
  source: z.enum(["WhatsApp", "Phone", "Walk-in", "Other"]),
  rentalOverride: z.number().int().min(0).max(9_999_999).optional(),
  depositOverride: z.number().int().min(0).max(999_999).optional(),
});

export async function addRequest(db: Client, body: unknown) {
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    throw new RequestError(400, "Check your name, phone number, email and trip details. Accept the rental terms before sending.");
  }
  return saveRequest(db, parsed.data);
}

// Called exclusively from the authenticated staff route. Public requests can
// never supply a source, a price override or a confirmed status.
export async function addManualBooking(db: Client, body: unknown, canReduce = false) {
  const parsed = manualSchema.safeParse(body);
  if (!parsed.success) {
    throw new RequestError(400, "Check the customer, trip details and agreed amounts.");
  }
  return saveRequest(db, parsed.data, canReduce);
}

export function checkAgreedAmounts(
  input: { rentalOverride?: number; depositOverride?: number },
  rental: number, deposit: number, canReduce: boolean,
) {
  if (!canReduce && ((input.rentalOverride ?? rental) < rental || (input.depositOverride ?? deposit) < deposit)) {
    throw new RequestError(403, "Only the Super Admin can reduce the suggested rental or security deposit before pick-up.");
  }
}

async function saveRequest(db: Client, data: z.infer<typeof requestSchema> | z.infer<typeof manualSchema>, canReduce = false) {
  const manual = "source" in data ? data : null;
  const { requestId, name, phone, email, notes, trip, vehicleId, addOnIds } = data;
  const [vehicle, settings] = await Promise.all([getCar(db, vehicleId), getSettings(db)]);
  const { locations } = activeSettings(settings);
  const outdated = new RequestError(409, "Pickup locations or charges changed. Refresh the page and review your trip again.");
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
  const settingsChanged = settings.revision !== (data.settingsRevision ?? 0);
  if (settingsChanged || (vehicle && vehicle.revision !== (data.revision ?? 0))) {
    const { rows } = await db.execute(findRequest);
    if (rows[0]?.fingerprint === fingerprint) {
      return { reference: String(rows[0].reference), status: rows[0].status as Status };
    }
    throw settingsChanged ? outdated : changed;
  }
  const invalid = validateTrip(trip, new Date(), false, locations);
  if (invalid) throw new RequestError(400, invalid);
  if (!data.outsideSandakan && requiresOutside(data.destination)) throw new RequestError(400, areaError);
  if (data.outsideSandakan && rentalDays(trip) < 2) {
    throw new RequestError(400, "Trips outside Sandakan require at least two rental days.");
  }
  if (!vehicle || !supportsTrip(vehicle, trip)) {
    throw new RequestError(400, "Choose a car offered at both locations.");
  }
  const extras = ADD_ONS.filter(item => addOnIds.includes(item.id)).map(item => item.name);
  if (extras.length !== addOnIds.length) throw new RequestError(400, "Check your selected extras.");

  // Keep a snapshot of the submitted quote even when the catalogue changes.
  const quote = estimate(vehicle, trip, addOnIds, locations, data.outsideSandakan);
  if (manual) {
    checkAgreedAmounts(manual, quote.rental, quote.deposit, canReduce);
    quote.total += (manual.rentalOverride ?? quote.rental) - quote.rental;
    quote.rental = manual.rentalOverride ?? quote.rental;
    quote.deposit = manual.depositOverride ?? quote.deposit;
  }
  const pickup = locations.find(item => item.id === trip.pickup)!;
  const dropOff = locations.find(item => item.id === trip.return)!;
  const now = new Date().toISOString();
  const details = {
    name, phone, email, notes, trip, extras,
    destination: data.destination, purpose: data.purpose, outsideSandakan: data.outsideSandakan,
    ...(!manual && { termsAcceptedAt: now, termsVersion: "sandakan-1" }),
    ...(manual && {
      source: manual.source,
      agreedRental: manual.rentalOverride !== undefined,
      agreedDeposit: manual.depositOverride !== undefined,
    }),
    vehicleName: `${vehicle.brand} ${vehicle.model}`,
    pickupLocation: pickupName(trip, locations), pickupHours: pickup.operatingHours,
    returnLocation: returnName(trip, locations), returnHours: dropOff.operatingHours,
    quote,
  };
  const reference = "GM-" + randomBytes(6).toString("hex").toUpperCase();
  const [start, end] = tripRange(trip);
  const [, result] = await db.batch([
    {
      sql: `INSERT INTO rental_requests
              (reference, request_id, fingerprint, vehicle_id, starts, ends, details, created_at, updated_at, status)
            SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
            WHERE EXISTS (SELECT 1 FROM fleet_cars WHERE id = ? AND revision = ?)
              AND EXISTS (SELECT 1 FROM site_settings WHERE id = 1 AND revision = ?)
              AND ? > ${malaysiaNow}
              AND NOT EXISTS (
              SELECT 1 FROM (${busyPeriods}) WHERE vehicle_id = ?
              AND starts < ? AND (ends IS NULL OR ends > ?)
            ) ON CONFLICT(request_id) DO NOTHING`,
      args: [reference, requestId, fingerprint, vehicleId, start, end, JSON.stringify(details),
        now, now, manual ? "confirmed" : "pending", vehicleId, vehicle.revision, settings.revision, start, vehicleId, end, start],
    },
    findRequest,
  ], "write");
  const saved = result.rows[0];
  if (!saved && (await getSettings(db)).revision !== settings.revision) throw outdated;
  if (!saved && (await getCar(db, vehicleId))?.revision !== vehicle.revision) throw changed;
  if (!saved) throw new RequestError(409, "This car is already reserved. Choose another car or different dates.");
  if (saved.fingerprint !== fingerprint) {
    throw new RequestError(409, "This request was already submitted with different details.");
  }
  return { reference: String(saved.reference), status: saved.status as Status };
}

const trackingSchema = z.strictObject({ reference: referenceSchema });
export const statusSchema = z.strictObject({ reference: referenceSchema, phone: phoneSchema });

export function verifyBookingPhone(details: Pick<StaffRequest, "phone">, phone: string) {
  if (normalizedPhone(details.phone) !== normalizedPhone(phone)) {
    throw new RequestError(404, "We could not match that reference and phone number.");
  }
}

async function matchingRequest(db: Client, body: unknown) {
  const parsed = statusSchema.safeParse(body);
  const missing = new RequestError(404, "We could not match that reference and phone number.");
  if (!parsed.success) throw missing;
  const { reference, phone } = parsed.data;
  const { rows } = await db.execute({
    sql: `SELECT r.details, ${effectiveStatus} AS status,
          EXISTS(SELECT 1 FROM booking_payments WHERE reference = r.reference) AS has_receipt
          FROM ${requestJoin} WHERE r.reference = ?`,
    args: [reference],
  });
  if (!rows.length) throw missing;
  const details: StaffRequest = JSON.parse(String(rows[0].details));
  verifyBookingPhone(details, phone);
  // Explicitly select the fields customers may retrieve. No contact or staff notes.
  const { vehicleName, trip, pickupLocation, returnLocation, quote, extras } = details;
  const summary = { reference, status: rows[0].status as Status, vehicleName,
    trip, pickupLocation, returnLocation, quote, extras };
  const proposed = summary.status === "confirmed" ? details.proposedTrip : undefined;
  const change = proposed ? {
    proposedTrip: {
      vehicleName: proposed.vehicleName, trip: proposed.trip, pickupLocation: proposed.pickupLocation,
      returnLocation: proposed.returnLocation, quote: proposed.quote, destination: proposed.destination,
      outsideSandakan: proposed.outsideSandakan,
    },
  } : (summary.status === "confirmed" && details.changeOutcome ? { changeOutcome: details.changeOutcome } : {});
  return { summary, storedPhone: details.phone, receiptAvailable: Boolean(rows[0].has_receipt), change };
}

export async function lookupStatus(db: Client, body: unknown) {
  return (await matchingRequest(db, body)).summary;
}

// A reference alone reveals only progress. A supplied phone must always match,
// even if the customer could have requested basic tracking without it.
export async function trackRequest(db: Client, body: unknown) {
  const parsed = trackingSchema.safeParse(body);
  if (!parsed.success) {
    const { summary, receiptAvailable, change } = await matchingRequest(db, body);
    return { ...summary, receiptAvailable, ...change };
  }
  const { reference } = parsed.data;
  const { rows } = await db.execute({
    sql: `SELECT ${effectiveStatus} AS status FROM ${requestJoin} WHERE r.reference = ?`,
    args: [reference],
  });
  if (!rows.length) throw new RequestError(404, "We could not match that request reference.");
  return { reference, status: rows[0].status as Status };
}

export async function withdrawRequest(db: Client, body: unknown) {
  const { summary, storedPhone } = await matchingRequest(db, body);
  // Staff might have confirmed the booking since the customer looked it up.
  const result = await db.execute({
    sql: `UPDATE rental_requests SET status = 'cancelled', updated_at = ?
          WHERE reference = ? AND status = 'pending' AND json_extract(details, '$.phone') = ?`,
    args: [new Date().toISOString(), summary.reference, storedPhone],
  });
  if (!result.rowsAffected) throw new RequestError(409, "Only pending requests can be cancelled here. Check the latest status.");
  return { ...summary, status: "cancelled" as const };
}

// Exactly the same version is rendered in the inbox and checked within each write.
// Edit and proposal IDs distinguish changes in the same millisecond. Payment changes
// matter too, since staff review outstanding rent and security at the handover.
const staffVersion = `json_array(r.reference, r.vehicle_id, r.status, r.updated_at,
  json_extract(r.details, '$.editId'), json_extract(r.details, '$.customerEditId'),
  json_extract(r.details, '$.proposedTrip.id'), json_extract(r.details, '$.changeDecisionId'),
  ${paymentRevision})`;

// Staff forms always supply a version. Internal callers can still operate on the
// current state without a form. Never return sensitive booking details as the version.
function reviewedBooking(reference: string, expectedVersion?: string) {
  if (expectedVersion === undefined) return { sql: "1", args: [] };
  return {
    sql: `(SELECT ${staffVersion} FROM (${staffSelect}) r WHERE r.reference = ?) = ?`,
    args: [reference, expectedVersion],
  };
}

export async function changeStatus(db: Client, reference: string, status: string, expectedVersion?: string) {
  if (!referenceSchema.safeParse(reference).success ||
      !["confirmed", "declined", "cancelled"].includes(status)) return "stale";

  const reviewed = reviewedBooking(reference, expectedVersion);
  const previous = status === "cancelled" ? "confirmed" : "pending";
  // An older pending request can predate destination checks. Bind the
  // confirmation to the exact quote we checked, even if an edit races it.
  let checkedDetails: string | null = null;
  if (status === "confirmed") {
    const { rows } = await db.execute({
      sql: "SELECT details FROM rental_requests WHERE reference = ? AND status = 'pending'",
      args: [reference],
    });
    if (!rows[0]) return "stale";
    checkedDetails = String(rows[0].details);
    if (!validAreaQuote(JSON.parse(checkedDetails))) return "area";
  }
  // Check and update in one write. Competing staff decisions cannot both win.
  const [update, current] = await db.batch([
    {
      sql: `UPDATE rental_requests AS target SET status = ?, updated_at = ?
            WHERE reference = ? AND status = ?
              AND ${reviewed.sql}
              AND NOT EXISTS (SELECT 1 FROM rental_handovers WHERE reference = target.reference)
              AND (? != 'cancelled' OR starts > ${cancellationCutoff})
              AND (? != 'confirmed' OR (
                details = ? AND starts > ${malaysiaNow} AND
                NOT EXISTS (
                  SELECT 1 FROM (${busyPeriods}) AS other WHERE other.vehicle_id = target.vehicle_id
                  AND other.starts < target.ends AND (other.ends IS NULL OR other.ends > target.starts)
                )
              ))`,
      args: [status, new Date().toISOString(), reference, previous, ...reviewed.args, status, status, checkedDetails],
    },
    {
      sql: `SELECT ${effectiveStatus} AS status, r.starts > ${malaysiaNow} AS upcoming,
              r.starts <= ${cancellationCutoff} AS cancellation_closed
            FROM ${requestJoin} WHERE r.reference = ? AND ${reviewed.sql}`,
      args: [reference, ...reviewed.args],
    },
  ], "write");
  if (update.rowsAffected === 1) return "updated";
  const row = current.rows[0];
  if (status === "cancelled" && row?.status === "confirmed" && row.cancellation_closed) return "cancellation-closed";
  return row?.status === "pending" && row.upcoming && status === "confirmed" ? "conflict" : "stale";
}

const handoverSchema = z.strictObject({
  odometer: z.int().min(0).max(9_999_999),
  fuel: z.int().min(0).max(100),
  notes: z.string().trim().max(1000).default(""),
  early: z.boolean().optional(),
});

const exceptionSchema = z.strictObject({
  token: z.string().regex(/^[a-f0-9]{64}$/),
  reason: z.string().trim().min(3).max(300).regex(/[\p{L}\p{N}]/u).regex(/^[^\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+$/u),
});

export async function recordHandover(
  db: Client,
  reference: string,
  action: string,
  body: unknown,
  expectedVersion?: string,
  override?: { token: string; reason: string },
): Promise<"updated" | "invalid" | "stale" | "conflict" | "payment" | "denied" | "override-invalid"> {
  const ref = referenceSchema.safeParse(reference);
  const input = handoverSchema.safeParse(body);
  if (!ref.success || !input.success || !["pickup", "return"].includes(action)) return "invalid";
  const reviewed = reviewedBooking(ref.data, expectedVersion);
  const { odometer, fuel, notes, early } = input.data;
  const now = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";

  // A physical handover starts now, even when the reservation starts later.
  // Write only if no other active rental, reservation or workshop visit can conflict.
  const write = action === "pickup" ? {
    sql: `INSERT INTO rental_handovers (reference, out_at, out_km, out_fuel, out_notes)
          SELECT r.reference, ${now}, ?, ?, ? FROM rental_requests r
          WHERE r.reference = ? AND r.status = 'confirmed' AND r.ends > ${malaysiaNow}
            AND (r.starts <= ${malaysiaNow} OR ? = 1) AND ${reviewed.sql}
            AND NOT EXISTS (
              SELECT 1 FROM (${busyPeriods}) AS busy
              WHERE busy.vehicle_id = r.vehicle_id AND busy.reference IS NOT r.reference
                AND (busy.active = 1 OR (busy.starts < r.ends AND busy.ends > ${malaysiaNow}))
            )
          ON CONFLICT(reference) DO NOTHING`,
    args: [odometer, fuel, notes, ref.data, early ? 1 : 0, ...reviewed.args],
  } : {
    sql: `UPDATE rental_handovers SET in_at = ${now}, in_km = ?, in_fuel = ?, in_notes = ?
          WHERE reference = ? AND in_at IS NULL AND out_km <= ? AND ${reviewed.sql}`,
    args: [odometer, fuel, notes, ref.data, odometer, ...reviewed.args],
  };

  const statements = [write, {
    sql: `SELECT ${effectiveStatus} AS status, r.starts > ${malaysiaNow} AS early,
            r.ends <= ${malaysiaNow} AS expired,
            EXISTS (SELECT 1 FROM (${pickupBalances}) b WHERE b.reference = r.reference
                    AND b.balance = 0 AND b.deposit_due = 0) AS settled
          FROM ${requestJoin} WHERE r.reference = ? AND ${reviewed.sql}`,
    args: [ref.data, ...reviewed.args],
  }];
  if (override === undefined) return save(db);

  const exception = exceptionSchema.safeParse(override);
  if (!exception.success || action !== "pickup" || !expectedVersion) return "override-invalid";
  const tx = await db.transaction("write");
  try {
    // Re-check the live session inside the write lock. No role, actor or amount
    // supplied by the browser is used to grant or record this permission.
    const actor = await sessionUser(tx, exception.data.token);
    if (actor?.id !== "superadmin" || actor.role !== "admin") return "denied";
    const inserted = await tx.execute({
      sql: `INSERT INTO pickup_payment_overrides
              (reference, actor_id, actor_name, actor_username, reason, balance, deposit_due)
            SELECT reference, ?, ?, ?, ?, balance, deposit_due FROM (${pickupBalances}) b
            WHERE reference = ? AND (balance > 0 OR deposit_due > 0)
              AND NOT EXISTS (SELECT 1 FROM rental_handovers h WHERE h.reference = b.reference)`,
      args: [actor.id, actor.name, actor.username, exception.data.reason, ref.data],
    });
    if (!inserted.rowsAffected) return "stale";
    const result = await save(tx);
    if (result === "updated") await tx.commit();
    return result;
  } finally {
    // Closing an uncommitted transaction rolls back the exception as well.
    tx.close();
  }

  async function save(connection: Client | Transaction): Promise<"updated" | "invalid" | "stale" | "payment" | "conflict"> {
    const [result, current] = "transaction" in connection
      ? await connection.batch(statements, "write") : await connection.batch(statements);
    if (result.rowsAffected) return "updated";
    const row = current.rows[0];
    if (action === "return") return row?.status === "active" ? "invalid" : "stale";
    if (row?.status !== "confirmed" || row.expired) return "stale";
    if (row.early && !early) return "invalid";
    return row.settled || override ? "conflict" : "payment";
  }
}

export async function listRequests(
  status: "all" | "changes" | Status,
  page: number,
  client?: Client,
  reference = "",
  search = "",
) {
  const db = client ?? await database();
  const size = 20;
  const term = search.trim().slice(0, 100);
  const query = reference.trim().toUpperCase();
  if (query && !referenceSchema.safeParse(query).success) return { items: [], hasMore: false };
  const { rows } = await db.execute({
    sql: `SELECT r.*, ${staffVersion} AS staff_version, ${paymentColumns},
            ${hasPaymentSlip} AS has_slip, o.actor_name AS override_name, o.actor_username AS override_username,
            o.reason AS override_reason, o.balance AS override_balance, o.deposit_due AS override_deposit_due
          FROM (${staffSelect}) r LEFT JOIN pickup_payment_overrides o USING(reference)
          WHERE (? = 'all' OR status = ? OR
            (? = 'changes' AND status = 'confirmed' AND json_type(details, '$.proposedTrip') = 'object'))
            AND (? = '' OR reference = ?)
            AND (? = '' OR instr(reference, upper(?))
              OR instr(lower(json_extract(details, '$.name')), lower(?))
              OR instr(lower(json_extract(details, '$.vehicleName')), lower(?)))
          ORDER BY CASE WHEN status = 'confirmed' AND json_type(details, '$.proposedTrip') = 'object'
            THEN 0 ELSE 1 END, created_at DESC, reference DESC LIMIT ? OFFSET ?`,
    args: [status, status, status, query, query, term, term, term, term, size + 1, (page - 1) * size],
  });
  const items = rows.slice(0, size).map(row => {
    const item = toStaffRequest(row);
    const track = item.status === "confirmed" || item.status === "active" || item.status === "returned" ||
      Number(row.entry_count) > 0 || Number(row.has_slip) === 1;
    const payment = track ? summarizePayments(item.status, item.quote, Number(row.paid), Number(row.held)) : null;
    return { ...item, payment, staffVersion: String(row.staff_version) };
  });
  return { items, hasMore: rows.length > size };
}
