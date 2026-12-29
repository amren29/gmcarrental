import { settleForPickup } from "./pickup-payments";
import { customerFields } from "./request-fields";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { createClient } from "@libsql/client";
import { defaultTrip } from "../src/lib/rental";
import { initialize } from "../src/lib/server/database";
import { addBlock, listBlocks, releaseBlock } from "../src/lib/server/blocks";
import { getUnavailableVehicleIds, tripRange } from "../src/lib/server/availability";
import { addRequest, changeStatus } from "../src/lib/server/requests";

async function fixture(t: TestContext) {
  const db = createClient({ url: "file::memory:" });
  t.after(() => db.close());
  await initialize(db);
  const trip = defaultTrip();
  const [starts, ends] = tripRange(trip);
  const request = { vehicleId: "v3", trip, requestId: randomUUID(), name: "Example", phone: "0123456789", ...customerFields };
  const block = { vehicleId: request.vehicleId, starts, ends, reason: "  Workshop  " };
  return { db, trip, request, block };
}

test("a block prevents booking and confirmation until staff release it", async t => {
  const { db, request, block, trip } = await fixture(t);
  const { reference } = await addRequest(db, request);
  assert.equal(await addBlock(db, block), "blocked");
  const [item] = await listBlocks(db);
  assert.equal(item.reason, "Workshop");
  assert.equal(item.ongoing, false);
  assert.deepEqual(await getUnavailableVehicleIds(trip, db), [block.vehicleId]);
  await assert.rejects(addRequest(db, { ...request, requestId: randomUUID() }), { status: 409 });
  assert.equal(await changeStatus(db, reference, "confirmed"), "conflict");
  assert.equal(await releaseBlock(db, "bad"), "invalid");
  assert.equal(await releaseBlock(db, item.id), "released");
  assert.equal(await releaseBlock(db, item.id), "stale");
  assert.deepEqual(await listBlocks(db), []);
  assert.equal(await changeStatus(db, reference, "confirmed"), "updated");
  assert.equal(await addBlock(db, block), "conflict");
});

test("simultaneous blocks have a single winner and allow adjacent slots and other cars", async t => {
  const { db, block } = await fixture(t);
  const results = await Promise.all([addBlock(db, block), addBlock(db, block)]);
  assert.deepEqual(results.sort(), ["blocked", "conflict"]);
  assert.equal(await addBlock(db, { ...block, vehicleId: "v1" }), "blocked");
  assert.equal(await addBlock(db, { ...block, starts: block.ends, ends: block.ends.slice(0, 11) + "12:00" }), "blocked");
  assert.equal((await listBlocks(db)).length, 3);
});

test("fleet blocks validate local calendar times, reasons and vehicles", async t => {
  const { db, block } = await fixture(t);
  for (const changes of [
    { reason: "  " }, { reason: "x".repeat(161) }, { reason: 42 }, { vehicleId: "unknown" },
    { starts: "2026-02-30T00:00" }, { starts: "2026-12-01T24:00" }, { ends: block.starts },
    { starts: block.starts + "Z" }, { starts: "2020-01-01T00:00", ends: "2020-01-03T00:00" },
  ]) {
    assert.equal(await addBlock(db, { ...block, ...changes }), "invalid");
  }
  assert.deepEqual(await listBlocks(db), []);
  assert.equal(await addBlock(db, { ...block, starts: "2020-01-01T00:00" }), "blocked");
  assert.equal((await listBlocks(db))[0].ongoing, true);
});

test("an overdue rental prevents a future manual block", async t => {
  const { db, request, block } = await fixture(t);
  const { reference } = await addRequest(db, request);
  await changeStatus(db, reference, "confirmed");
  await settleForPickup(db, reference);
  await db.execute("UPDATE rental_requests SET starts = '2020-01-01T10:00', ends = '2020-01-02T10:00'");
  await db.execute({
    sql: "INSERT INTO rental_handovers (reference, out_at, out_km, out_fuel, out_notes) VALUES (?, '2020-01-01T02:00:00Z', 0, 90, '')",
    args: [reference],
  });
  assert.equal(await addBlock(db, block), "conflict");
});
