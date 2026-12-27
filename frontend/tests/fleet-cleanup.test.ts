import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test, type TestContext } from "node:test";
import { createClient } from "@libsql/client";
import { VEHICLES } from "../src/lib/catalogue";
import { defaultTrip } from "../src/lib/rental";
import { tripRange } from "../src/lib/server/availability";
import { addBlock, listBlocks } from "../src/lib/server/blocks";
import { initialize } from "../src/lib/server/database";
import { listFleet, saveCar } from "../src/lib/server/fleet";

function fixture(t: TestContext) {
  const db = createClient({ url: "file::memory:" });
  t.after(() => db.close());
  return db;
}

test("an existing fleet, even an empty one, never receives missing samples on upgrade", async t => {
  for (const empty of [true, false]) {
    const db = fixture(t);
    await db.execute(`CREATE TABLE fleet_cars (
      id TEXT PRIMARY KEY, revision INTEGER NOT NULL DEFAULT 0, details TEXT NOT NULL, last_edit TEXT
    )`);
    if (!empty) await db.execute({
      sql: "INSERT INTO fleet_cars (id, revision, details, last_edit) VALUES (?, ?, ?, ?)",
      args: ["v1", 2, JSON.stringify({ ...VEHICLES[0], dailyPrice: 275 }), "edited"],
    });
    const before = (await db.execute("SELECT * FROM fleet_cars")).rows;
    await initialize(db);
    assert.deepEqual((await db.execute("SELECT * FROM fleet_cars")).rows, before);
  }
});

test("sample deletions survive restarts and legacy startup, and staff can still add a car", async t => {
  const db = await initialize(fixture(t));
  assert.equal((await listFleet(db)).length, VEHICLES.length);
  await db.execute("DELETE FROM fleet_cars WHERE id = 'v1'");
  await initialize(db);
  assert.equal((await listFleet(db)).length, VEHICLES.length - 1);
  await db.execute("DELETE FROM fleet_cars");
  // Simulate the previous preview reconnecting to the same database.
  await db.execute({
    sql: `INSERT OR IGNORE INTO fleet_cars (id, details) VALUES ${VEHICLES.map(() => "(?, ?)").join(", ")}`,
    args: VEHICLES.flatMap(car => [car.id, JSON.stringify(car)]),
  });
  await initialize(db);
  assert.deepEqual(await listFleet(db), []);
  const id = await saveCar(db, {
    createKey: randomUUID(), id: "", revision: 0, brand: "Test", model: "Sedan", year: 2025,
    category: "sedan", seats: 5, doors: 4, luggage: 2, fuelType: "petrol", transmission: "automatic",
    airConditioning: true, unlimitedMileage: true, mileage: "unlimited", dailyPrice: 100,
    weeklyPrice: 650, monthlyPrice: 2100, deposit: 200, status: "available", description: "",
    features: [], images: [], pickupLocations: ["5"],
  }, []);
  await initialize(db);
  assert.deepEqual((await listFleet(db)).map(car => car.id), [id]);
});

test("a vehicle deleted just before a maintenance block write leaves no orphan", async t => {
  const db = await initialize(fixture(t));
  const [starts, ends] = tripRange(defaultTrip());
  const racingDB = new Proxy(db, {
    get(target, key) {
      if (key !== "execute") return Reflect.get(target, key);
      return async (stmt: { sql: string; args: string[] }) => {
        if (stmt.sql.includes("INSERT INTO vehicle_blocks")) {
          await db.execute("DELETE FROM fleet_cars WHERE id = 'v1'");
        }
        return db.execute(stmt);
      };
    },
  });
  assert.notEqual(await addBlock(racingDB, { vehicleId: "v1", starts, ends, reason: "Repair" }), "blocked");
  assert.deepEqual(await listBlocks(db), []);
});
