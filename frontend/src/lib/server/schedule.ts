import type { Client } from "@libsql/client";
import type { PickupPin } from "../airport-pickup";
import { malaysiaToday } from "../rental";
import { tripRange } from "./availability";
import { database } from "./database";
import { staffSelect, toStaffRequest } from "./requests";

export type ScheduleEvent = {
  reference: string;
  vehicle: string;
  vehicleId: string;
  name: string;
  location: string;
  pin?: PickupPin;
  kind: "Pick-up" | "Return";
  at: string;
  overdue: boolean;
};

export async function getSchedule(now = new Date(), client?: Client) {
  const db = client ?? await database();
  const today = malaysiaToday(now);
  const until = malaysiaToday(new Date(now.getTime() + 8 * 86_400_000));
  const [requests, count] = await db.batch([
    {
      // Include missed pick-ups and late returns, even from before this week.
      sql: `${staffSelect} WHERE r.status = 'confirmed' AND h.in_at IS NULL
        AND ((h.out_at IS NULL AND r.starts < ?) OR r.ends < ?)`,
      args: [until, until],
    },
    "SELECT count(*) AS pending FROM rental_requests WHERE status = 'pending'",
  ], "read");

  const events: ScheduleEvent[] = [];
  for (const row of requests.rows) {
    const item = toStaffRequest(row);
    const [start, end] = tripRange(item.trip);
    const common = { reference: item.reference, vehicle: item.vehicleName, vehicleId: item.vehicleId, name: item.name };
    const isDue = (date: string) => new Date(date + ":00+08:00") <= now;
    if (!item.pickup) {
      events.push({ ...common, location: item.pickupLocation, pin: item.trip.pickupPin, kind: "Pick-up", at: start, overdue: isDue(start) });
    }
    // Plan for a confirmed car's return, but only flag it overdue when it went out.
    if (end < until && (item.pickup || !isDue(end))) {
      events.push({ ...common, location: item.returnLocation, pin: item.trip.returnPin, kind: "Return", at: end, overdue: isDue(end) });
    }
  }
  events.sort((a, b) => a.at.localeCompare(b.at));
  return {
    today,
    pending: Number(count.rows[0].pending),
    overdue: events.filter(event => event.overdue),
    remaining: events.filter(event => !event.overdue && event.at.startsWith(today)),
    upcoming: events.filter(event => event.at.slice(0, 10) > today),
  };
}
