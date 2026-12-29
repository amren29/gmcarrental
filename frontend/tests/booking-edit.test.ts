import { settleForPickup } from "./pickup-payments";
import { customerFields } from "./request-fields";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test, type TestContext } from "node:test";
import { createClient } from "@libsql/client";
import { defaultTrip, malaysiaToday, withDuration } from "../src/lib/rental";
import { getUnavailableVehicleIds, tripRange } from "../src/lib/server/availability";
import { addBlock } from "../src/lib/server/blocks";
import { previewEdit, readEdit, saveEdit } from "../src/lib/server/booking-edit";
import { initialize } from "../src/lib/server/database";
import { addManualBooking, addRequest, lookupStatus, recordHandover } from "../src/lib/server/requests";

async function fixture(t: TestContext, status: "pending" | "confirmed" | "active" | "overdue" = "confirmed") {
  const db = createClient({ url: "file::memory:" });
  t.after(() => db.close());
  await initialize(db);
  const request = { name: "Test driver", phone: "0000000000", trip: defaultTrip(), addOnIds: ["a1"],
    requestId: randomUUID(), vehicleId: "v3", revision: 0 };
  const manual = { ...request, source: "Phone", rentalOverride: 220, depositOverride: 0 };
  const { reference } = status === "pending" ? await addRequest(db, { ...request, ...customerFields }) : await addManualBooking(db, manual, true);
  if (status === "active" || status === "overdue") {
    await settleForPickup(db, reference);
    assert.equal(await recordHandover(db, reference, "pickup", { early: true, odometer: 200, fuel: 70 }), "updated");
  }
  if (status === "overdue") {
    // Backdate the entire three-day rental, including the actual pickup and customer receipt.
    const pickupDate = malaysiaToday(new Date(Date.now() - 4 * 86_400_000));
    const trip = withDuration({ ...request.trip, pickupDate }, 3);
    await db.execute({ sql: "UPDATE rental_requests SET starts=?, ends=?, details=json_set(details,'$.trip',json(?))",
      args: [...tripRange(trip), JSON.stringify(trip)] });
    await db.execute({ sql: "UPDATE rental_handovers SET out_at=?", args: [pickupDate + "T02:00:00.000Z"] });
  }
  const read = async () => (await readEdit(db, reference)).booking;
  const original = await read();
  const edit = { reference, version: original.version, vehicleId: original.vehicleId, revision: 0, trip: original.trip };
  return { db, edit, original, read, manual };
}

test("changing a pending request updates the customer receipt without reserving either car", async t => {
  const { db, edit, manual, original } = await fixture(t, "pending");
  const trip = withDuration(edit.trip, 2);
  for (const change of [{ pickup: "9" }, { return: "10" }]) {
    await assert.rejects(saveEdit(db, { ...edit, vehicleId: "v1", trip: { ...trip, ...change } }), { status: 400 });
  }
  const { booking } = await saveEdit(db, { ...edit, vehicleId: "v1", trip });
  assert.equal(booking.status, "pending");
  assert.deepEqual(booking.quote, { days: 2, rental: 240, extras: 0, total: 240, deposit: 300 });
  const receipt = await lookupStatus(db, { reference: edit.reference, phone: manual.phone });
  assert.deepEqual(receipt.trip, trip);
  assert.equal(receipt.vehicleName, "Toyota Vios");
  assert.equal(receipt.pickupLocation, original.pickupLocation);
  assert.equal(receipt.returnLocation, original.returnLocation);
  assert.deepEqual(receipt.quote, booking.quote);
  assert.deepEqual(await getUnavailableVehicleIds(manual.trip, db), []);
});

test("extensions preserve the agreed rental and add only the current rate difference", async t => {
  const { db, edit, original, read } = await fixture(t);
  await db.execute("UPDATE fleet_cars SET revision=1, details=json_set(details,'$.dailyPrice',90) WHERE id='v3'");
  const extension = { ...edit, trip: withDuration(edit.trip, 7) };
  await assert.rejects(saveEdit(db, extension), { status: 409 });
  const revised = { ...extension, revision: 1 };
  const preview = await previewEdit(db, revised);
  assert.ok(!preview.unavailable.includes(edit.vehicleId));
  assert.deepEqual(preview.quote, { days: 7, rental: 220 + 500 - 3 * 90, extras: 105, total: 555, deposit: 0 });
  assert.deepEqual(await read(), original);
  const { booking } = await saveEdit(db, revised);
  assert.deepEqual(booking.quote, preview.quote);
  assert.notEqual(booking.version, edit.version);
  assert.deepEqual(await getUnavailableVehicleIds({ ...extension.trip, pickupDate: edit.trip.returnDate }, db), ["v3"]);
});

test("a workshop hold added after preview prevents a swap and preserves the original booking", async t => {
  const { db, edit, original, read } = await fixture(t);
  const swap = { ...edit, vehicleId: "v1" };
  assert.deepEqual((await previewEdit(db, swap)).unavailable, []);
  const [starts] = tripRange(edit.trip);
  assert.equal(await addBlock(db, { vehicleId: "v1", starts, ends: edit.trip.pickupDate + "T10:01", reason: "Service" }), "blocked");
  assert.deepEqual(await previewEdit(db, swap), { unavailable: ["v1"], quote: null });
  await assert.rejects(saveEdit(db, swap), { status: 409 });
  assert.deepEqual(await read(), original);
  assert.deepEqual(await getUnavailableVehicleIds({ ...edit.trip, pickupTime: "10:01" }, db), ["v3"]);
});

test("concurrent swaps using the same version commit exactly one new reservation", async t => {
  const { db, edit, read } = await fixture(t);
  const results = await Promise.allSettled(["v1", "v2"].map(vehicleId => saveEdit(db, { ...edit, vehicleId })));
  const winner = results.find(result => result.status === "fulfilled");
  assert.ok(winner);
  assert.equal(results.find(result => result.status === "rejected")?.reason.status, 409);
  const current = await read();
  assert.deepEqual(current, winner.value.booking);
  assert.ok(["v1", "v2"].includes(current.vehicleId));
  assert.equal(current.quote.rental, current.vehicleId === "v1" ? 360 : 660);
  assert.equal(current.quote.deposit, current.vehicleId === "v1" ? 300 : 500);
  assert.deepEqual(await getUnavailableVehicleIds(edit.trip, db), [current.vehicleId]);
  await assert.rejects(saveEdit(db, edit), { status: 409 });
});

test("a return between preview and save cannot be undone by a stale extension", async t => {
  const { db, edit, manual } = await fixture(t, "active");
  const extension = { ...edit, trip: withDuration(edit.trip, 4) };
  assert.ok((await previewEdit(db, extension)).quote);
  assert.equal(await recordHandover(db, edit.reference, "return", { odometer: 400, fuel: 60 }), "updated");
  await assert.rejects(saveEdit(db, extension), { status: 409 });
  const receipt = await lookupStatus(db, { reference: edit.reference, phone: manual.phone });
  assert.equal(receipt.status, "returned");
  assert.deepEqual(receipt.trip, edit.trip);
  assert.deepEqual(await getUnavailableVehicleIds(edit.trip, db), []);
});

test("active rentals lock the car and pickup and may extend exactly to the next reservation", async t => {
  const { db, edit, original, read, manual } = await fixture(t, "active");
  const trip = withDuration(edit.trip, 4);
  const next = withDuration({ ...trip, pickupDate: trip.returnDate }, 1);
  await addManualBooking(db, { ...manual, requestId: randomUUID(), trip: next }, true);
  for (const change of [{ vehicleId: "v1" }, { trip: { ...trip, pickupTime: "10:01" } },
    { trip: { ...trip, pickup: "9" } }, { trip: withDuration(trip, 2) }, { rentalOverride: -1 }, { depositOverride: 0.5 }]) {
    await assert.rejects(saveEdit(db, { ...edit, trip, ...change }), { status: 400 });
  }
  const overlap = { ...edit, trip: { ...trip, returnTime: "10:01" } };
  assert.ok((await previewEdit(db, overlap)).unavailable.includes(edit.vehicleId));
  await assert.rejects(saveEdit(db, overlap), { status: 409 });
  assert.deepEqual(await read(), original);
  const { booking } = await saveEdit(db, { ...edit, trip, rentalOverride: 330, depositOverride: 50 });
  assert.equal(booking.status, "active");
  assert.deepEqual(booking.quote, { days: 4, rental: 330, extras: 60, total: 390, deposit: 50 });
});

test("only a future extension can replace an overdue rental’s open-ended hold", async t => {
  const { db, edit, original, read, manual } = await fixture(t, "overdue");
  const after = manual.trip;
  assert.deepEqual(await getUnavailableVehicleIds(after, db), ["v3"]);
  await assert.rejects(saveEdit(db, { ...edit, trip: { ...edit.trip, returnTime: "12:00" } }), { status: 400 });
  assert.deepEqual(await read(), original);
  const trip = { ...edit.trip, returnDate: after.pickupDate };
  const { booking } = await saveEdit(db, { ...edit, trip });
  assert.equal(booking.status, "active");
  assert.deepEqual(booking.trip, trip);
  assert.deepEqual(await getUnavailableVehicleIds({ ...after, pickupTime: "09:59" }, db), ["v3"]);
  assert.deepEqual(await getUnavailableVehicleIds(after, db), []);
});

test("a shorter negotiated rental keeps its discount without losing charges or overriding an explicit price", async t => {
  const { db, edit } = await fixture(t);
  await db.execute("UPDATE fleet_cars SET revision=1, details=json_set(details,'$.dailyPrice',160) WHERE id='v3'");
  const unchanged = await previewEdit(db, { ...edit, revision: 1 });
  assert.equal(unchanged.quote?.rental, 220);
  const change = { ...edit, revision: 1, trip: withDuration(edit.trip, 1) };
  const preview = await previewEdit(db, change);
  assert.deepEqual(preview.quote, { days: 1, rental: 73, extras: 15, deposit: 0, total: 88 });
  assert.equal((await previewEdit(db, { ...change, rentalOverride: 99 })).quote?.rental, 99);
  assert.equal((await previewEdit(db, { ...change, rentalOverride: 0 }, true)).quote?.rental, 0);
  const { booking } = await saveEdit(db, change);
  assert.deepEqual(booking.quote, preview.quote);
});

test("a cheaper weekly package cannot make an extension free after a rate rise", async t => {
  const { db, edit } = await fixture(t);
  await db.execute("UPDATE fleet_cars SET revision=1, details=json_set(details,'$.dailyPrice',160,'$.weeklyPrice',150) WHERE id='v3'");
  const extension = { ...edit, revision: 1, trip: withDuration(edit.trip, 7) };
  const { quote } = await previewEdit(db, extension);
  assert.equal(quote?.rental, Math.round(220 * 150 / 480));
  assert.deepEqual((await saveEdit(db, extension)).booking.quote, quote);
});

test("an explicitly free rental remains free when shortened and a positive agreement never rounds to zero", async t => {
  const { db, edit } = await fixture(t);
  const { booking } = await saveEdit(db, { ...edit, rentalOverride: 1 }, true);
  const oneDay = { ...edit, version: booking.version, trip: withDuration(edit.trip, 1) };
  assert.equal((await previewEdit(db, oneDay)).quote?.rental, 1);
  const complimentary = await saveEdit(db, { ...edit, version: booking.version, rentalOverride: 0 }, true);
  assert.equal((await previewEdit(db, { ...oneDay, version: complimentary.booking.version })).quote?.rental, 0);
});
