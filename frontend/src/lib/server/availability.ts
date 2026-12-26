import type { Client } from "@libsql/client";
import type { Trip } from "../rental";
import { database } from "./database";

// Date and time strings are validated, zero-padded and always in Malaysia time.
// Half-open intervals let another rental begin exactly when a car is returned.
export function tripRange(trip: Trip) {
  return [`${trip.pickupDate}T${trip.pickupTime}`, `${trip.returnDate}T${trip.returnTime}`] as const;
}

export const malaysiaNow = "strftime('%Y-%m-%dT%H:%M', 'now', '+8 hours')";

// All inventory checks use this query, including the write that confirms a request.
// An early pickup extends the start. Overdue cars have no known end until checked in.
export const reservedPeriods = `
  SELECT r.reference, r.vehicle_id,
    CASE WHEN h.out_at IS NULL THEN r.starts
      ELSE MIN(r.starts, strftime('%Y-%m-%dT%H:%M', h.out_at, '+8 hours')) END AS starts,
    CASE WHEN h.out_at IS NOT NULL AND r.ends <= ${malaysiaNow} THEN NULL ELSE r.ends END AS ends,
    h.out_at IS NOT NULL AS active
  FROM rental_requests r LEFT JOIN rental_handovers h ON h.reference = r.reference
  WHERE r.status = 'confirmed' AND h.in_at IS NULL`;

export const busyPeriods = `${reservedPeriods}
  UNION ALL
  SELECT NULL, vehicle_id, starts, ends, 0 FROM vehicle_blocks`;

export async function getUnavailableVehicleIds(trip: Trip, client?: Client, exceptReference?: string): Promise<string[]> {
  const [start, end] = tripRange(trip);
  const db = client ?? await database();
  const { rows } = await db.execute({
    sql: `SELECT DISTINCT vehicle_id FROM (${busyPeriods})
          WHERE (? IS NULL OR reference IS NOT ?) AND starts < ? AND (ends IS NULL OR ends > ?)`,
    args: [exceptReference ?? null, exceptReference ?? null, end, start],
  });
  return rows.map(row => String(row.vehicle_id));
}
