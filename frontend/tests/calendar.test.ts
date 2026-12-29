import { settleForPickup } from "./pickup-payments";
import { customerFields } from "./request-fields";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { createClient } from "@libsql/client";
import { defaultTrip, malaysiaToday } from "../src/lib/rental";
import { initialize } from "../src/lib/server/database";
import { getUnavailableVehicleIds, tripRange } from "../src/lib/server/availability";
import { addBlock, releaseBlock } from "../src/lib/server/blocks";
import { getSchedule } from "../src/lib/server/schedule";
import { getCalendar } from "../src/lib/server/calendar";
import { calendarPeriod } from "../src/app/admin/calendar/period";
import { dailyState } from "../src/app/admin/calendar/day-state";
import { addManualBooking, addRequest, changeStatus, listRequests, lookupStatus } from "../src/lib/server/requests";

test("calendar navigation handles leap months and year boundaries in Sabah", () => {
  const leap = calendarPeriod("2028-02-14", "month", "2027-12-31");
  assert.equal(leap.dates.length, 29);
  assert.equal(leap.until, "2028-03-01");
  const week = calendarPeriod("2027-02-29", "week", "2027-12-31");
  assert.equal(week.dates[0], "2027-12-31");
  assert.equal(week.dates[6], "2028-01-06");
  assert.equal(week.next, "2028-01-07");
});

test("partial-day reservations merge adjacent blocks and do not count pending requests as holds", () => {
  const base = { vehicleId: "v1", reference: null, source: "Fleet", label: "Workshop" };
  const pending = { ...base, starts: "2028-01-01T09:00", ends: "2028-01-02T10:00", kind: "pending" as const };
  const held = [
    pending,
    { ...base, starts: "2028-01-01T10:00", ends: "2028-01-01T11:30", kind: "blocked" as const },
    { ...base, starts: "2028-01-01T11:30", ends: "2028-01-01T14:00", kind: "confirmed" as const },
  ];
  const date = "2028-01-01";
  const end = "2028-01-02";
  const now = "2028-01-01T08:00";
  const state = dailyState(held, date, end, now, false);
  assert.deepEqual(state.openings, ["08:00–10:00", "14:00–24:00"]);
  assert.equal(state.pending, 1);
  assert.equal(dailyState([pending], date, end, now, false).status, "free");
  assert.deepEqual(dailyState([], date, end, now, true).openings, []);
  assert.equal(dailyState(held, date, end, date + "T14:00", false).status, "free");
});

async function fixture(t: TestContext) {
  const db = createClient({ url: "file::memory:" });
  t.after(() => db.close());
  await initialize(db);
  const trip = defaultTrip(new Date(Date.now() + 86_400_000));
  const base = { name: "Test driver", phone: "0000000000", trip,
    requestId: randomUUID(), vehicleId: "v3", revision: 0 };
  const request = { ...base, ...customerFields };
  const booking = { ...base, addOnIds: ["a1"], source: "WhatsApp", rentalOverride: 220, depositOverride: 0, notes: "Internal note" };
  const events = async () => (await getCalendar(malaysiaToday(), trip.returnDate, db)).events;
  return { db, request, booking, trip, events };
}

test("staff entries reserve immediately and preserve agreed rate, extras and deposit in schedule and tracker", async t => {
  const { db, booking, trip, events } = await fixture(t);
  const saved = await addManualBooking(db, booking, true);
  assert.equal(saved.status, "confirmed");
  assert.deepEqual(await addManualBooking(db, booking, true), saved);
  const { items } = await listRequests("confirmed", 1, db);
  assert.equal(items.length, 1);
  assert.equal(items[0].source, "WhatsApp");
  assert.deepEqual(items[0].quote, { rental: 220, days: 3, extras: 45, total: 265, deposit: 0 });
  assert.equal((await events())[0].source, "WhatsApp");
  const scheduled = (await getSchedule(new Date(), db)).upcoming.filter(item => item.reference === saved.reference);
  assert.equal(scheduled.length, 2);
  assert.ok(scheduled.every(event => event.vehicleId === "v3"));
  const tracked = await lookupStatus(db, { reference: saved.reference, phone: booking.phone });
  assert.equal(tracked.quote.total, 265);
  assert.ok(!("notes" in tracked) && !("source" in tracked));
  assert.deepEqual(await getUnavailableVehicleIds(trip, db), ["v3"]);
  await assert.rejects(addManualBooking(db, { ...booking, rentalOverride: 100 }, true), { status: 409 });
  await assert.rejects(addManualBooking(db, { ...booking, requestId: randomUUID() }, true), { status: 409 });
  const next = { ...trip, pickupDate: trip.returnDate, returnDate: defaultTrip(new Date(Date.now()+4*86400000)).returnDate };
  assert.deepEqual(await getUnavailableVehicleIds(next, db), []);
  assert.equal(await changeStatus(db, saved.reference, "cancelled"), "updated");
  assert.deepEqual(await events(), []);
  assert.deepEqual(await getUnavailableVehicleIds(trip, db), []);
});

test("web requests stay pending and never set staff-only fields, even during competing confirmations", async t => {
  const { db, booking, request, events } = await fixture(t);
  await assert.rejects(addRequest(db, booking), { status: 400 });
  await assert.rejects(addRequest(db, { ...request, rentalOverride: 1 }), { status: 400 });
  const saved = await addRequest(db, request);
  assert.equal((await events())[0].kind, "pending");
  const outcomes = await Promise.all([
    addManualBooking(db, { ...booking, requestId: randomUUID() }, true).then(() => "updated", err => err.status === 409 ? "conflict" : "error"),
    changeStatus(db, saved.reference, "confirmed"),
  ]);
  assert.deepEqual(outcomes.sort(), ["conflict","updated"]);
  assert.equal((await events()).filter(event => event.kind === "confirmed").length, 1);
});

test("calendar honors partial maintenance, overdue pickups, actual returns and half-open date bounds", async t => {
  const { db, booking, trip, events } = await fixture(t);
  const [starts] = tripRange(trip);
  const ends = trip.pickupDate + "T11:00";
  await addBlock(db, { vehicleId: "v3", starts, ends, reason: "Workshop" });
  const [block] = await events();
  assert.deepEqual([block.kind, block.starts, block.ends, block.label], ["blocked", starts, ends, "Workshop"]);
  assert.deepEqual((await getCalendar(malaysiaToday(), trip.pickupDate, db)).events, []);
  await assert.rejects(addManualBooking(db, booking, true), { status: 409 });
  await releaseBlock(db, String((await db.execute("SELECT id FROM vehicle_blocks")).rows[0].id));
  const { reference } = await addManualBooking(db, booking, true);
  await settleForPickup(db, reference);
  await db.execute({ sql: "UPDATE rental_requests SET starts = ?, ends = ? WHERE reference = ?",
    args: ["2020-01-01T10:00", "2020-01-02T10:00", reference] });
  await db.execute({ sql: "INSERT INTO rental_handovers (reference,out_at,out_km,out_fuel,out_notes) VALUES (?, ?, 0, 100, '')",
    args: [reference, "2020-01-01T01:00:00.000Z"] });
  const [overdue] = await events();
  assert.equal(overdue.kind, "overdue");
  assert.equal(overdue.ends, null);
  await assert.rejects(addManualBooking(db, { ...booking, requestId: randomUUID() }, true), { status: 409 });
  await db.execute("UPDATE rental_handovers SET in_at = '2020-01-02T03:00:00.000Z'");
  const [past] = (await getCalendar("2020-01-01", "2020-01-03", db)).events;
  assert.deepEqual([past.kind, past.starts, past.ends], ["returned", "2020-01-01T09:00", "2020-01-02T11:00"]);
  assert.deepEqual(await events(), []);
});

test("invalid ranges, stale prices, bad contacts, negative overrides and hidden cars never create reservations", async t => {
  const { db, booking, trip } = await fixture(t);
  for (const range of [["2026-02-30","2026-03-01"], ["2026-01-01","2026-04-01"], ["2026-02-01","2026-02-01"]]) {
    await assert.rejects(getCalendar(range[0], range[1], db));
  }
  for (const change of [{ source: "unknown" }, { revision: undefined }, { phone: "1" }, { rentalOverride: -10 },
    { depositOverride: 1.4 }, { status: "active" }, { trip: { ...trip, pickupTime: "03:00" } }]) {
    await assert.rejects(addManualBooking(db, { ...booking, ...change }, true), { status: 400 });
  }
  await assert.rejects(addManualBooking(db, { ...booking, revision: 9 }, true), { status: 409 });
  await db.execute("UPDATE fleet_cars SET details = json_set(details,'$.status','inactive') WHERE id='v3'");
  await assert.rejects(addManualBooking(db, booking, true), { status: 400 });
  assert.equal((await listRequests("all", 1, db)).items.length, 0);
});
