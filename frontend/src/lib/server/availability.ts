import type { Client } from "@libsql/client";
import type { Trip } from "../rental";
import { database } from "./database";

// Date and time strings are validated, zero-padded and always in Malaysia time.
// Half-open intervals let another rental begin exactly when a car is returned.
export function tripRange(trip: Trip) {
  return [`${trip.pickupDate}T${trip.pickupTime}`, `${trip.returnDate}T${trip.returnTime}`] as const;
}

export async function getUnavailableVehicleIds(trip: Trip, client?: Client): Promise<string[]> {
  const [start, end] = tripRange(trip);
  const db = client ?? await database();
  const { rows } = await db.execute({
    sql: `SELECT DISTINCT vehicle_id FROM rental_requests
          WHERE status = 'confirmed' AND starts < ? AND ends > ?`,
    args: [end, start],
  });
  return rows.map(row => String(row.vehicle_id));
}
