import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { createClient, type Client } from "@libsql/client";
import { initialize } from "../src/lib/server/database";
import { getOverview } from "../src/lib/server/overview";

const now = new Date("2030-01-01T16:15:00Z"); // 2 January, 00:15 in Sabah.

async function fixture(t: TestContext) {
  const db = await initialize(createClient({ url: "file::memory:" }));
  t.after(() => db.close());
  return db;
}

async function request(db: Client, id: number, status: string, proposal = false) {
  const created = "2030-01-01T10:0" + id + ":00Z";
  await db.execute({
    sql: `INSERT INTO rental_requests VALUES (?, ?, 'fixture', ?, '2030-01-02T00:15',
      '2030-01-02T12:00', ?, ?, ?, ?)`,
    args: ["ref" + id, "req" + id, "v" + id, status, JSON.stringify({
      vehicleName: "Car " + id, name: "Renter " + id, phone: "Private number", notes: "Private notes",
      quote: { total: 120 + id, deposit: 0 }, proposedTrip: proposal ? { id: "open" } : undefined,
    }), created, created],
  });
}

test("a cleared fleet and ledger give a complete, empty 30-day Sabah overview", async t => {
  const db = await fixture(t);
  await db.execute("DELETE FROM fleet_cars");
  const result = await getOverview(now, db);
  assert.equal(result.today, "2030-01-02");
  assert.equal(result.openEnquiries, 0);
  assert.deepEqual(result.fleet, { total: 0, available: 0, rented: 0, unavailable: 0 });
  assert.deepEqual([result.pending, result.changes, result.confirmed, result.active], [0, 0, 0, 0]);
  assert.deepEqual(result.recent, []);
  assert.equal(result.collections.length, 30);
  assert.deepEqual(result.collections[0], { date: "2029-12-04", amount: 0 });
  assert.deepEqual(result.collections[29], { date: result.today, amount: 0 });
  assert.ok(result.collections.every(day => day.amount === 0));
});

test("bookings, open changes, handovers and inventory match the current rental state", async t => {
  const db = await fixture(t);
  await request(db, 1, "pending");
  await request(db, 2, "confirmed", true);
  await request(db, 3, "confirmed", true);
  await request(db, 4, "confirmed");
  await request(db, 5, "cancelled");
  await request(db, 6, "declined");
  await db.batch([
    "UPDATE rental_requests SET starts='2030-01-01T08:00', ends='2030-01-01T12:00' WHERE reference='ref3'",
    `INSERT INTO booking_payments VALUES
      ('payment3','ref3','rental',12300,'Cash','2030-01-01','',''),
      ('payment4','ref4','rental',12400,'Cash','2030-01-01','','')`,
    `INSERT INTO rental_handovers (reference, out_at, out_km, out_fuel, out_notes, in_at) VALUES
      ('ref3','2030-01-01T00:00Z',100,75,'',NULL), ('ref4','2030-01-01T15:00Z',200,75,'','2030-01-01T16:10Z')`,
    `UPDATE fleet_cars SET details=json_set(details, '$.status', 'inactive') WHERE id IN ('v3','v5')`,
    `INSERT INTO vehicle_blocks VALUES
      ('block1','v6','2030-01-02T00:15','2030-01-03T00:00','Workshop',''),
      ('block2','v1','2030-01-01T00:00','2030-01-02T00:15','Workshop','')`,
  ], "write");
  const result = await getOverview(now, db);
  assert.deepEqual([result.pending, result.changes, result.confirmed, result.active], [1, 1, 1, 1]);
  // v3 remains out despite being hidden. v2 is booked, v5 hidden and v6 blocked.
  assert.equal(result.fleet.rented, 1);
  assert.equal(result.fleet.unavailable, 3);
  assert.equal(result.fleet.available, result.fleet.total - 4);
  assert.deepEqual(result.recent.map(row => row.status), ["declined", "cancelled", "returned", "active", "confirmed"]);
  assert.deepEqual(result.recent[0], { name: "Renter 6", vehicleName: "Car 6", reference: "ref6",
    createdAt: "2030-01-01T10:06:00Z", status: "declined", total: 126 });
  assert.doesNotMatch(JSON.stringify(result), /Private/);
});

test("daily collections use ledger dates, include advances and refunds, and exclude security deposits", async t => {
  const db = await fixture(t);
  await request(db, 1, "confirmed");
  await db.execute(`INSERT INTO booking_payments VALUES
    ('1','ref1','rental',500,'Cash','2029-12-03','',''),
    ('2','ref1','advance',2000,'Cash','2029-12-04','',''),
    ('3','ref1','rental',8801,'Cash','2029-12-04','',''),
    ('4','ref1','refund',200,'Cash','2029-12-04','',''),
    ('5','ref1','security',500,'Cash','2029-12-05','',''),
    ('6','ref1','release',100,'Cash','2029-12-06','',''),
    ('7','ref1','refund',300,'Cash','2030-01-02','',''),
    ('8','ref1','rental',600,'Cash','2030-01-03','','')`);
  const result = await getOverview(now, db);
  assert.deepEqual(result.collections.filter(row => row.amount !== 0), [
    { date: "2029-12-04", amount: 10601 }, { date: "2030-01-02", amount: -300 },
  ]);
});
