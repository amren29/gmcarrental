import type { Client } from "@libsql/client";
import { malaysiaToday } from "../rental";
import { busyPeriods } from "./availability";
import { database } from "./database";
import { staffSelect, type Status } from "./requests";

export type Overview = {
  today: string;
  hasContacts: boolean;
  openEnquiries: number;
  pending: number;
  changes: number;
  confirmed: number;
  active: number;
  fleet: { total: number; available: number; rented: number; unavailable: number };
  collections: { date: string; amount: number }[]; // Net rental collections in sen.
  recent: {
    reference: string; vehicleName: string; name: string; createdAt: string;
    status: Status; total: number; // Quoted rental total in whole RM.
  }[];
};

// The caller must verify the staff session. One read transaction keeps the
// counts, latest requests, inventory and payment chart on the same snapshot.
export async function getOverview(now = new Date(), client?: Client): Promise<Overview> {
  const db = client ?? await database();
  const today = malaysiaToday(now);
  const dates = Array.from({ length: 30 }, (_, index) =>
    malaysiaToday(new Date(now.getTime() - (29 - index) * 86_400_000)));
  const [requests, inventory, receipts, recent] = await db.batch([
    `SELECT
       (SELECT COUNT(*) FROM enquiries WHERE status = 'open') AS open_enquiries,
       EXISTS (SELECT 1 FROM site_settings WHERE id = 1 AND
         (json_extract(details, '$.phone') != '' OR json_extract(details, '$.whatsapp') != ''
          OR json_extract(details, '$.email') != '')) AS has_contacts,
       COUNT(CASE WHEN status = 'pending' THEN 1 END) AS pending,
       COUNT(CASE WHEN status = 'confirmed' THEN 1 END) AS confirmed,
       COUNT(CASE WHEN status = 'confirmed' AND json_type(details, '$.proposedTrip') = 'object' THEN 1 END) AS changes,
       COUNT(CASE WHEN status = 'active' THEN 1 END) AS active
     FROM (${staffSelect})`,
    {
      // An unreturned car is still out even if it is overdue or hidden.
      // A scheduled reservation without a handover is unavailable, not out.
      sql: `WITH clock AS (SELECT strftime('%Y-%m-%dT%H:%M', ?, '+8 hours') AS at),
            busy AS (
              SELECT vehicle_id, MAX(active) AS rented FROM (${busyPeriods}), clock
              WHERE active = 1 OR (starts <= at AND (ends IS NULL OR ends > at))
              GROUP BY vehicle_id
            )
            SELECT COUNT(*) AS total, COUNT(CASE WHEN busy.rented = 1 THEN 1 END) AS rented,
              COUNT(CASE WHEN busy.vehicle_id IS NULL AND json_extract(f.details, '$.status') = 'available' THEN 1 END) AS available
            FROM fleet_cars f LEFT JOIN busy ON busy.vehicle_id = f.id`,
      args: [now.toISOString()],
    },
    {
      sql: `SELECT paid_on, SUM(CASE WHEN kind = 'refund' THEN -amount_sen ELSE amount_sen END) AS amount
            FROM booking_payments WHERE paid_on BETWEEN ? AND ? AND kind IN ('advance', 'rental', 'refund')
            GROUP BY paid_on`,
      args: [dates[0], today],
    },
    `SELECT reference, created_at, status, json_extract(details, '$.name') AS name,
       json_extract(details, '$.vehicleName') AS vehicle, json_extract(details, '$.quote.total') AS total
     FROM (${staffSelect}) ORDER BY created_at DESC, reference DESC LIMIT 5`,
  ], "read");

  const counts = requests.rows[0];
  const fleet = inventory.rows[0];
  const total = Number(fleet.total);
  const available = Number(fleet.available);
  const rented = Number(fleet.rented);
  const amounts = new Map(receipts.rows.map(row => [String(row.paid_on), Number(row.amount)]));
  return {
    openEnquiries: Number(counts.open_enquiries),
    today, hasContacts: Boolean(counts.has_contacts), pending: Number(counts.pending), changes: Number(counts.changes),
    confirmed: Number(counts.confirmed), active: Number(counts.active),
    fleet: { total, available, rented, unavailable: total - available - rented },
    collections: dates.map(date => ({ date, amount: amounts.get(date) ?? 0 })),
    recent: recent.rows.map(row => ({
      reference: String(row.reference), createdAt: String(row.created_at), status: row.status as Status,
      vehicleName: String(row.vehicle), name: String(row.name), total: Number(row.total),
    })),
  };
}
