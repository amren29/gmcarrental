import { getSettings } from "./locations";
import { randomUUID } from "node:crypto";
import type { Client, Row } from "@libsql/client";
import { z } from "zod";
import { VEHICLES } from "../catalogue";
import type { FleetCar, FleetInput } from "../fleet-fields";
import { database, isSampleCatalogue } from "./database";
import { FleetError, prepareImages } from "./fleet-photos";

const label = (max: number) => z.string().trim().min(1).max(max).regex(/^[^\p{Cc}]+$/u);
const count = (min: number, max: number) => z.number().int().min(min).max(max);
const price = count(1, 999999);
const fleetSchema = z.strictObject({
  createKey: z.uuid().optional(),
  id: z.string().regex(/^(?:v[1-9]\d{0,5}|c[a-f0-9]{12})?$/),
  revision: count(0, Number.MAX_SAFE_INTEGER),
  brand: label(40), model: label(60), year: count(1950, new Date(Date.now() + 8 * 3600000).getUTCFullYear() + 1),
  category: z.enum(["mini", "economy", "sedan", "suv", "mpv", "luxury", "van"]),
  transmission: z.enum(["automatic", "manual"]), fuelType: z.enum(["diesel", "petrol", "electric", "hybrid"]),
  seats: count(1, 20), doors: count(1, 8), luggage: count(0, 20),
  airConditioning: z.boolean(), unlimitedMileage: z.boolean(), mileage: label(40),
  dailyPrice: price, weeklyPrice: price, monthlyPrice: price, deposit: count(0, 999999),
  description: z.string().trim().max(1000), features: z.array(label(60)).max(20),
  images: z.array(label(160)).max(4), status: z.enum(["available", "inactive"]),
  pickupLocations: z.array(z.string().regex(/^[a-zA-Z0-9]{1,32}$/))
    .min(1).max(500).refine(ids => new Set(ids).size === ids.length),
});

function decode(row: Row): FleetCar {
  const car: FleetCar = { ...JSON.parse(String(row.details)), id: String(row.id), revision: Number(row.revision) };
  // Only adjust the old, unedited sample copy. Never rewrite staff descriptions.
  if (car.id === "v3" && car.revision === 0 && car.description === VEHICLES[2].description.replace("Sandakan", "Kota Kinabalu")) {
    car.description = VEHICLES[2].description;
  }
  return car;
}

export async function getCar(db: Client, id: string) {
  const { rows } = await db.execute({
    sql: "SELECT id, revision, details FROM fleet_cars WHERE id = ?", args: [id],
  });
  return rows.length ? decode(rows[0]) : null;
}

export async function listFleet(db: Client, visibleOnly = false) {
  const { rows } = await db.execute({
    sql: `SELECT id, revision, details FROM fleet_cars
          WHERE ? = 0 OR json_extract(details, '$.status') = 'available'
          ORDER BY id LIKE 'c%' DESC, CASE WHEN id LIKE 'c%' THEN -rowid ELSE rowid END`,
    args: [visibleOnly ? 1 : 0],
  });
  return rows.map(decode);
}

export async function publicFleet(): Promise<FleetCar[]> {
  if (isSampleCatalogue()) {
    // Read-only sample catalogue for unconfigured development builds.
    return VEHICLES.filter(car => car.status === "available").map(car => ({ ...car, revision: 0 }));
  }
  // Never republish hidden cars or old prices if a configured database goes offline.
  return listFleet(await database(), true);
}

export async function saveCar(db: Client, value: unknown, files: File[]) {
  const parsed = fleetSchema.safeParse(value);
  if (!parsed.success) {
    const field = parsed.error.issues[0].path[0];
    const name = typeof field === "string" ? field.replace(/[A-Z]/g, c => " " + c.toLowerCase()) : "car details";
    throw new FleetError(400, "Check the " + name + " and try again.");
  }
  const { createKey, ...input } = parsed.data;
  const { locations } = await getSettings(db);
  if (input.pickupLocations.some(id => !locations.some(point => point.active !== false && point.id === id))) {
    throw new FleetError(400, "Check the pickup locations. Refresh to see available locations.");
  }
  if (!input.unlimitedMileage && !/^[1-9]\d{0,4}km\/day$/.test(input.mileage)) {
    throw new FleetError(400, "Enter a valid daily mileage limit.");
  }
  const { id: previousId, revision, ...values }: FleetInput = input;
  const previous = previousId ? await getCar(db, previousId) : null;
  if (previousId && !previous) throw new FleetError(404, "This car could not be found.");
  const stale = new FleetError(409, "Someone else changed this car. Open it again from Cars to see the latest details.");
  if ((previous?.revision ?? 0) !== revision) throw stale;
  if (!previousId && !createKey) throw new FleetError(400, "Reopen Add car before saving.");
  const id = previousId || "c" + createKey!.toLowerCase().replaceAll("-", "").slice(0, 12);
  const { images, additions, removed } = await prepareImages(values.images, files, previous?.images ?? []);
  const details = JSON.stringify({
    rating: 0, reviewCount: 0, supplier: "GM Car Rental", instantConfirmation: false, freeCancellation: false,
    ...previous, ...values, id, images, revision: undefined,
    mileage: values.unlimitedMileage ? "unlimited" : values.mileage,
  });

  // A single write batch commits both the car and photos. The edit marker makes all
  // photo writes no-ops if a concurrent update already used this revision.
  const edit = randomUUID();
  const [saved] = await db.batch([
    previous ? {
      sql: `UPDATE fleet_cars SET details = ?, revision = revision + 1, last_edit = ?
            WHERE id = ? AND revision = ?`,
      args: [details, edit, id, revision],
    } : {
      sql: "INSERT INTO fleet_cars (id, revision, details, last_edit) VALUES (?, 1, ?, ?) ON CONFLICT(id) DO NOTHING",
      args: [id, details, edit],
    },
    ...additions.map(photo => ({
      sql: `INSERT INTO fleet_photos (id, vehicle_id, data)
            SELECT ?, id, ? FROM fleet_cars WHERE id = ? AND last_edit = ?`,
      args: [photo.id, photo.data, id, edit],
    })),
    ...removed.map(key => ({
      sql: `DELETE FROM fleet_photos WHERE id = ? AND vehicle_id = ?
            AND EXISTS (SELECT 1 FROM fleet_cars WHERE id = ? AND last_edit = ?)`,
      args: [key, id, id, edit],
    })),
  ], "write");
  if (!saved.rowsAffected) {
    if (!previous) throw new FleetError(409, "This car has already been saved. Open Cars to review it.");
    throw stale;
  }
  return id;
}
