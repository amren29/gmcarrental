import { randomUUID } from "node:crypto";
import type { Client } from "@libsql/client";
import { z } from "zod";
import { getCar } from "./fleet";
import { busyPeriods, malaysiaNow } from "./availability";

// Store the same zero-padded Sabah wall times as rental_requests, regardless of host timezone.
const localMinute = z.string().refine(value => {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value)) return false;
  const date = new Date(value + ":00Z");
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 16) === value;
});

const blockSchema = z.strictObject({
  vehicleId: z.string().min(1).max(32),
  starts: localMinute,
  ends: localMinute,
  reason: z.string().trim().min(1).max(160).regex(/^[^\p{Cc}]+$/u),
});

export async function addBlock(db: Client, input: unknown) {
  const parsed = blockSchema.safeParse(input);
  if (!parsed.success) return "invalid";
  const { vehicleId, starts, ends, reason } = parsed.data;
  if (starts >= ends || Date.parse(ends + ":00+08:00") <= Date.now()) return "invalid";
  // Read the car in the insert so concurrent cleanup cannot leave an orphan block.
  const result = await db.execute({
    sql: `INSERT INTO vehicle_blocks (id, vehicle_id, starts, ends, reason, created_at)
          SELECT ?, id, ?, ?, ?, ? FROM fleet_cars
          WHERE id = ? AND NOT EXISTS (
            SELECT 1 FROM (${busyPeriods}) AS busy
            WHERE busy.vehicle_id = ? AND busy.starts < ? AND (busy.ends IS NULL OR busy.ends > ?)
          )`,
    args: [randomUUID(), starts, ends, reason, new Date().toISOString(), vehicleId, vehicleId, ends, starts],
  });
  if (result.rowsAffected) return "blocked";
  return await getCar(db, vehicleId) ? "conflict" : "invalid";
}

export async function releaseBlock(db: Client, id: unknown) {
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return "invalid";
  const result = await db.execute({
    sql: `DELETE FROM vehicle_blocks WHERE id = ? AND ends > ${malaysiaNow}`,
    args: [parsed.data],
  });
  return result.rowsAffected ? "released" : "stale";
}

export async function listBlocks(db: Client) {
  const result = await db.execute(
    `SELECT id, vehicle_id, starts, ends, reason, starts <= ${malaysiaNow} AS ongoing
     FROM vehicle_blocks WHERE ends > ${malaysiaNow} ORDER BY starts, vehicle_id`,
  );
  return result.rows.map(row => ({
    id: String(row.id), vehicleId: String(row.vehicle_id), reason: String(row.reason),
    starts: String(row.starts), ends: String(row.ends), ongoing: Boolean(row.ongoing),
  }));
}
