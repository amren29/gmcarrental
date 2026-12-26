import type { Client } from "@libsql/client";
import { malaysiaNow, reservedPeriods } from "./availability";
import { database } from "./database";
import { listFleet } from "./fleet";

export type CalendarEvent = {
  vehicleId: string;
  kind: "confirmed" | "active" | "overdue" | "blocked" | "pending" | "returned";
  starts: string;
  ends: string | null;
  reference: string | null;
  label: string;
  source: string;
};

function calendarDate(day: string) {
  const time = Date.parse(day + "T00:00:00Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(time) ||
      new Date(time).toISOString().slice(0, 10) !== day) throw new Error("Invalid calendar date");
  return time;
}

// Bounds are Sabah dates, inclusive at the start and exclusive at the end.
// Reuse the reservation query so early pickups and overdue rentals match search.
// Only the staff calendar receives renter names. Contact data stays in the inbox.
export async function getCalendar(from: string, until: string, client?: Client) {
  const days = (calendarDate(until) - calendarDate(from)) / 86_400_000;
  if (days < 1 || days > 42) throw new Error("Invalid calendar range");
  const db = client ?? await database();
  const [cars, [clock, periods]] = await Promise.all([
    listFleet(db),
    db.batch([
      `SELECT ${malaysiaNow} AS now`,
      {
        sql: `WITH calendar AS (
          SELECT p.vehicle_id, p.starts, p.ends, p.reference,
            CASE WHEN p.ends IS NULL THEN 'overdue' WHEN p.active THEN 'active' ELSE 'confirmed' END AS kind,
            json_extract(r.details, '$.name') AS label, json_extract(r.details, '$.source') AS source
          FROM (${reservedPeriods}) p JOIN rental_requests r ON r.reference = p.reference
          UNION ALL
          SELECT vehicle_id, starts, ends, NULL, 'blocked', reason, 'Fleet' FROM vehicle_blocks
          UNION ALL
          SELECT vehicle_id, starts, ends, reference, 'pending',
            json_extract(details, '$.name'), json_extract(details, '$.source')
          FROM rental_requests WHERE status = 'pending'
          UNION ALL
          SELECT r.vehicle_id, strftime('%Y-%m-%dT%H:%M', h.out_at, '+8 hours'),
            strftime('%Y-%m-%dT%H:%M', h.in_at, '+8 hours'), r.reference, 'returned',
            json_extract(r.details, '$.name'), json_extract(r.details, '$.source')
          FROM rental_handovers h JOIN rental_requests r ON h.reference = r.reference
          WHERE h.in_at IS NOT NULL
        ) SELECT * FROM calendar WHERE starts < ? AND (ends IS NULL OR ends > ?)
          ORDER BY starts, vehicle_id, reference`,
        args: [until + "T00:00", from + "T00:00"],
      },
    ], "read"),
  ]);
  const events = periods.rows.map((row): CalendarEvent => ({
    vehicleId: String(row.vehicle_id), starts: String(row.starts),
    ends: row.ends === null ? null : String(row.ends),
    reference: row.reference === null ? null : String(row.reference),
    kind: row.kind as CalendarEvent["kind"], label: String(row.label),
    source: String(row.source ?? "Website"),
  }));
  return { cars, events, now: String(clock.rows[0].now) };
}
