import { settleForPickup } from "./pickup-payments";
import { customerFields } from "./request-fields";
import { randomUUID, randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { createClient } from "@libsql/client";
import { ADD_ONS, LOCATIONS, VEHICLES } from "../src/lib/catalogue";
import { defaultTrip, estimate, withDuration } from "../src/lib/rental";
import { initialize } from "../src/lib/server/database";
import { getUnavailableVehicleIds } from "../src/lib/server/availability";
import { addRequest, changeStatus, listRequests, lookupStatus, recordHandover, withdrawRequest } from "../src/lib/server/requests";
import { checkLimit } from "../src/lib/server/security";
import { POST } from "../src/app/api/requests/route";
import { POST as statusPOST } from "../src/app/api/requests/status/route";

async function fixture(t: TestContext) {
  const db = createClient({ url: "file::memory:" });
  t.after(() => db.close());
  await initialize(db);
  const request = {
    requestId: randomUUID(),
    name: "  Example Renter  ",
    phone: "+60 12-000 1111",
    vehicleId: "v3",
    trip: defaultTrip(new Date(Date.now() + 86_400_000)),
    revision: 0,
    ...customerFields,
  };
  return { db, request };
}

test("a retry creates one pending request and saves the server-calculated quote", async t => {
  const { db, request } = await fixture(t);
  const saved = await addRequest(db, request);
  assert.match(saved.reference, /^GM-[A-F0-9]{12}$/);
  assert.deepEqual(saved, { reference: saved.reference, status: "pending" });
  assert.deepEqual(await addRequest(db, request), saved);
  await assert.rejects(addRequest(db, { ...request, name: "Changed" }), { status: 409 });
  const { items } = await listRequests("pending", 1, db);
  assert.equal(items.length, 1);
  assert.equal(items[0].name, "Example Renter");
  assert.deepEqual(items[0].trip, request.trip);
  const car = VEHICLES.find(vehicle => vehicle.id === request.vehicleId)!;
  assert.deepEqual(items[0].quote, estimate(car, request.trip, []));
  assert.deepEqual(items[0].extras, []);
  assert.equal(items[0].destination, request.destination);
  assert.equal(items[0].purpose, request.purpose);
  assert.equal(items[0].email, request.email);
  assert.equal(items[0].termsAcceptedAt, items[0].createdAt);
  assert.ok(items[0].termsVersion);
});

test("unknown data, fake prices, malformed contacts and unavailable trips are rejected", async t => {
  const { db, request } = await fixture(t);
  for (const overrides of [
    { name: " " }, { email: "x" }, { phone: "01234" }, { requestId: "bad" },
    { vehicleId: "unknown" }, { total: 1 }, { status: "confirmed" },
    { addOnIds: ["fake"] }, { addOnIds: [ADD_ONS[0].id] }, { addOnIds: [ADD_ONS[0].id, ADD_ONS[0].id] },
    { email: "" }, { email: undefined }, { destination: " " }, { purpose: " " },
    { destination: "x".repeat(121) }, { purpose: "x".repeat(121) },
    { outsideSandakan: "false" }, { outsideSandakan: undefined }, { termsAccepted: false },
    { termsAccepted: undefined }, { settingsRevision: undefined }, { outsideFee: 0 },
    { trip: { ...request.trip, return: "unknown" } },
    { trip: { ...request.trip, pickupDate: "2001-01-01" } },
    { trip: { ...request.trip, returnDate: request.trip.pickupDate } },
  ]) {
    await assert.rejects(addRequest(db, { ...request, ...overrides }), { status: 400 });
  }
  assert.equal((await listRequests("all", 1, db)).items.length, 0);
});

test("out-of-area requests require two billed days and the server applies RM 50 per day", async t => {
  const { db, request } = await fixture(t);
  const outside = { ...request, destination: "Lahad Datu", outsideSandakan: true };
  const oneDay = withDuration(request.trip, 1);
  await assert.rejects(addRequest(db, { ...outside, trip: oneDay }), { status: 400 });
  await assert.rejects(addRequest(db, { ...outside, settingsRevision: 1 }), { status: 409 });
  const trip = { ...oneDay, returnTime: "10:30" };
  const saved = await addRequest(db, { ...outside, trip });
  const { items } = await listRequests("pending", 1, db);
  assert.equal(items.length, 1);
  assert.equal(items[0].reference, saved.reference);
  assert.equal(items[0].outsideSandakan, true);
  assert.equal(items[0].quote.days, 2);
  assert.equal(items[0].quote.outsideFee, 100);
  assert.equal(items[0].quote.total, items[0].quote.rental + 100);
});

test("fee changes require a fresh quote and never overwrite a previously accepted request", async t => {
  const { db, request } = await fixture(t);
  const original = await addRequest(db, request);
  await db.execute(`UPDATE site_settings SET revision=revision+1,
    details=json_set(details,'$.locations[0].pickupFee',12,'$.locations[0].returnFee',7)`);
  assert.deepEqual(await addRequest(db, request), original);
  const next = { ...request, requestId: randomUUID() };
  await assert.rejects(addRequest(db, next), { status: 409 });
  const revised = await addRequest(db, { ...next, settingsRevision: 1 });
  const before = await lookupStatus(db, { reference: original.reference, phone: request.phone });
  const after = await lookupStatus(db, { reference: revised.reference, phone: request.phone });
  assert.equal(before.quote.total, before.quote.rental);
  assert.equal(after.quote.total, before.quote.total + 19);
  assert.equal(after.quote.pickupFee, 12);
  assert.equal(after.quote.returnFee, 7);

  await db.execute(`UPDATE site_settings SET revision=revision+1,
    details=json_set(details,'$.locations[0].active',json('false'))`);
  await assert.rejects(addRequest(db, { ...request, requestId: randomUUID(), settingsRevision: 2 }), { status: 400 });
  assert.deepEqual(await lookupStatus(db, { reference: revised.reference, phone: request.phone }), after);
});

test("only one overlapping confirmation succeeds and cancellation restores availability", async t => {
  const { db, request } = await fixture(t);
  const first = await addRequest(db, request);
  const second = await addRequest(db, { ...request, requestId: randomUUID() });
  assert.deepEqual(await getUnavailableVehicleIds(request.trip, db), []);
  const results = await Promise.all([first, second].map(entry =>
    changeStatus(db, entry.reference, "confirmed")));
  assert.deepEqual(results.sort(), ["conflict", "updated"]);
  assert.deepEqual(await getUnavailableVehicleIds(request.trip, db), [request.vehicleId]);
  await assert.rejects(addRequest(db, { ...request, requestId: randomUUID() }), { status: 409 });

  const { items } = await listRequests("confirmed", 1, db);
  assert.equal(items.length, 1);
  const reference = items[0].reference;
  assert.equal(await changeStatus(db, reference, "declined"), "stale");
  assert.equal(await changeStatus(db, reference, "cancelled"), "updated");
  assert.deepEqual(await getUnavailableVehicleIds(request.trip, db), []);
  assert.equal(await changeStatus(db, reference, "confirmed"), "stale");
});

test("adjacent rentals do not overlap and staff can decline a request", async t => {
  const { db, request } = await fixture(t);
  const first = await addRequest(db, request);
  await changeStatus(db, first.reference, "confirmed");
  const trip = { ...request.trip, pickupDate: request.trip.returnDate, returnTime: "13:00" };
  assert.deepEqual(await getUnavailableVehicleIds(trip, db), []);
  const next = await addRequest(db, { ...request, requestId: randomUUID(), trip });
  assert.equal(await changeStatus(db, next.reference, "declined"), "updated");
  assert.equal(await changeStatus(db, next.reference, "confirmed"), "stale");
});

test("staff reference search finds only the matching booking and combines with status", async t => {
  const { db, request } = await fixture(t);
  const { reference } = await addRequest(db, request);
  await addRequest(db, { ...request, requestId: randomUUID() });
  const page = await listRequests("all", 1, db, reference.toLowerCase());
  assert.deepEqual(page.items.map(item => item.reference), [reference]);
  assert.equal((await listRequests("declined", 1, db, reference)).items.length, 0);
  assert.equal((await listRequests("all", 1, db, "invalid")).items.length, 0);
});

test("the staff list can find a customer, car or partial reference within a status filter", async t => {
  const { db, request } = await fixture(t);
  const { reference } = await addRequest(db, { ...request, vehicleId: "v1", name: "Aina Rafiq", notes: "private note" });
  await addRequest(db, { ...request, requestId: randomUUID(), name: "John Smith", vehicleId: "v3" });
  await changeStatus(db, reference, "confirmed");
  for (const query of ["rAFIq", "Toyota Vios", reference.slice(3).toLowerCase()]) {
    const found = await listRequests("all", 1, db, "", query);
    assert.deepEqual(found.items.map(item => item.reference), [reference]);
  }
  for (const query of ["Aina", "%", "private note"]) {
    assert.equal((await listRequests("pending", 1, db, "", query)).items.length, 0);
  }
});

test("full trip lookup requires both fields and never returns personal data", async t => {
  const { db, request } = await fixture(t);
  const { reference } = await addRequest(db, { ...request, email: "renter@example.test", notes: "Private customer note" });
  await changeStatus(db, reference, "confirmed");
  const car = VEHICLES.find(item => item.id === request.vehicleId)!;
  const airport = LOCATIONS.find(item => item.id === request.trip.pickup)!.name;
  assert.deepEqual(await lookupStatus(db, { reference: reference.toLowerCase(), phone: "0120001111" }),
    {
      reference, status: "confirmed", trip: request.trip, vehicleName: car.brand + " " + car.model,
      pickupLocation: airport, returnLocation: airport, quote: estimate(car, request.trip, []),
      extras: [],
    });
  await assert.rejects(lookupStatus(db, { reference, phone: "0120001112" }), { status: 404 });
  await assert.rejects(lookupStatus(db, { reference: "GM-000000000000", phone: request.phone }), { status: 404 });
});

test("only a matching customer can withdraw a pending request", async t => {
  const { db, request } = await fixture(t);
  const { reference } = await addRequest(db, request);
  const credentials = { reference, phone: "0120001111" };
  await assert.rejects(withdrawRequest(db, { reference, phone: "0120002222" }), { status: 404 });
  const pending = await lookupStatus(db, credentials);
  assert.equal(pending.status, "pending");
  const withdrawn = await withdrawRequest(db, credentials);
  assert.deepEqual(withdrawn, { ...pending, status: "cancelled" });
  assert.deepEqual(await lookupStatus(db, credentials), withdrawn);
  assert.equal(await changeStatus(db, reference, "confirmed"), "stale");
  await assert.rejects(withdrawRequest(db, credentials), { status: 409 });
});

test("racing customer withdrawal and staff confirmation have a single winner", async t => {
  const { db, request } = await fixture(t);
  const { reference } = await addRequest(db, request);
  const credentials = { reference, phone: request.phone };
  const [withdrawal, confirmation] = await Promise.allSettled([
    withdrawRequest(db, credentials), changeStatus(db, reference, "confirmed"),
  ]);
  assert.equal(confirmation.status, "fulfilled");
  const result = await lookupStatus(db, credentials);
  if (withdrawal.status === "fulfilled") {
    assert.equal(confirmation.value, "stale");
    assert.equal(result.status, "cancelled");
  } else {
    assert.equal(withdrawal.reason.status, 409);
    assert.equal(confirmation.value, "updated");
    assert.equal(result.status, "confirmed");
  }
});

const pickup = { odometer: 15000, fuel: 90, notes: "Small scratch", early: true };
const dropoff = { odometer: 15250, fuel: 80, notes: "No new damage" };

test("pickup and return capture readings once, update both views and release availability", async t => {
  const { db, request } = await fixture(t);
  const { reference } = await addRequest(db, request);
  const credentials = { reference, phone: request.phone };
  assert.equal(await recordHandover(db, reference, "pickup", pickup), "stale");
  await changeStatus(db, reference, "confirmed");
  await settleForPickup(db, reference);
  assert.equal(await recordHandover(db, reference, "return", dropoff), "stale");
  for (const invalid of [{ fuel: -1 }, { fuel: 101 }, { odometer: 1.5 }, { early: false }, { notes: "x".repeat(1001) }]) {
    assert.equal(await recordHandover(db, reference, "pickup", { ...pickup, ...invalid }), "invalid");
  }
  const competing = await Promise.all([1, 2].map(() => recordHandover(db, reference, "pickup", pickup)));
  assert.deepEqual(competing.sort(), ["stale", "updated"]);
  assert.equal(await changeStatus(db, reference, "cancelled"), "stale");
  await assert.rejects(withdrawRequest(db, credentials), { status: 409 });
  const active = await lookupStatus(db, credentials);
  assert.equal(active.status, "active");
  assert.equal((await addRequest(db, request)).status, "active");
  assert.equal((await listRequests("confirmed", 1, db)).items.length, 0);
  const { items } = await listRequests("active", 1, db);
  assert.equal(items[0].pickup?.odometer, pickup.odometer);
  assert.equal(items[0].pickup?.notes, pickup.notes);
  assert.equal(items[0].dropoff, null);
  assert.equal("pickup" in active, false);
  assert.equal(await recordHandover(db, reference, "return", { ...dropoff, odometer: 13500 }), "invalid");
  assert.equal(await recordHandover(db, reference, "return", dropoff), "updated");
  assert.equal(await recordHandover(db, reference, "return", dropoff), "stale");
  assert.equal(await changeStatus(db, reference, "cancelled"), "stale");
  const returned = (await listRequests("returned", 1, db)).items[0];
  assert.equal(returned.dropoff?.fuel, dropoff.fuel);
  assert.equal(returned.dropoff?.notes, dropoff.notes);
  assert.ok(Date.parse(returned.dropoff!.at) >= Date.parse(returned.pickup!.at));
  assert.deepEqual(await lookupStatus(db, credentials), { ...active, status: "returned" });
  assert.deepEqual(await getUnavailableVehicleIds(request.trip, db), []);
});

test("an early pickup cannot cross another booking, then blocks the earlier dates", async t => {
  const { db, request } = await fixture(t);
  const later = { ...request, requestId: randomUUID(), trip: defaultTrip(new Date(Date.now() + 7 * 86400000)) };
  const first = await addRequest(db, request);
  const next = await addRequest(db, later);
  await changeStatus(db, first.reference, "confirmed");
  await changeStatus(db, next.reference, "confirmed");
  await settleForPickup(db, first.reference);
  await settleForPickup(db, next.reference);
  assert.equal(await recordHandover(db, next.reference, "pickup", pickup), "conflict");
  assert.equal(await recordHandover(db, first.reference, "pickup", pickup), "updated");
  assert.equal(await recordHandover(db, next.reference, "pickup", pickup), "conflict");
  await recordHandover(db, first.reference, "return", dropoff);
  const earlier = await addRequest(db, { ...request, requestId: randomUUID() });
  assert.equal(await recordHandover(db, next.reference, "pickup", pickup), "updated");
  assert.deepEqual(await getUnavailableVehicleIds(request.trip, db), [request.vehicleId]);
  assert.equal(await changeStatus(db, earlier.reference, "confirmed"), "conflict");
  await assert.rejects(addRequest(db, { ...request, requestId: randomUUID() }), { status: 409 });
});

test("an overdue rental blocks even future dates until the car is returned", async t => {
  const { db, request } = await fixture(t);
  const { reference } = await addRequest(db, request);
  await changeStatus(db, reference, "confirmed");
  await settleForPickup(db, reference);
  assert.equal(await recordHandover(db, reference, "pickup", pickup), "updated");
  const future = defaultTrip(new Date(Date.now() + 10 * 86400000));
  assert.deepEqual(await getUnavailableVehicleIds(future, db), []);
  await db.execute("UPDATE rental_requests SET starts='2001-01-01T10:00', ends='2001-01-02T10:00'");
  assert.deepEqual(await getUnavailableVehicleIds(future, db), [request.vehicleId]);
  assert.equal(await recordHandover(db, reference, "return", dropoff), "updated");
  assert.deepEqual(await getUnavailableVehicleIds(future, db), []);
});

test("a maintenance block prevents search, requests, confirmation and early pickup", async t => {
  const { db, request } = await fixture(t);
  const { reference } = await addRequest(db, request);
  const later = { ...request, requestId: randomUUID(), trip: defaultTrip(new Date(Date.now() + 7 * 86400000)) };
  const next = await addRequest(db, later);
  await db.execute({
    sql: "INSERT INTO vehicle_blocks (id, vehicle_id, starts, ends, reason, created_at) VALUES (?,?,?,?,?,?)",
    args: [randomUUID(), request.vehicleId, request.trip.pickupDate + "T10:00",
      request.trip.returnDate + "T10:00", "Service", new Date().toISOString()],
  });
  assert.deepEqual(await getUnavailableVehicleIds(request.trip, db), [request.vehicleId]);
  const adjacent = { ...request.trip, pickupDate: request.trip.returnDate, returnTime: "13:00" };
  assert.deepEqual(await getUnavailableVehicleIds(adjacent, db), []);
  await assert.rejects(addRequest(db, { ...request, requestId: randomUUID() }), { status: 409 });
  assert.equal(await changeStatus(db, reference, "confirmed"), "conflict");
  assert.equal(await changeStatus(db, next.reference, "confirmed"), "updated");
  await settleForPickup(db, next.reference);
  assert.equal(await recordHandover(db, next.reference, "pickup", pickup), "conflict");
});

test("limits are enforced independently for sign-in and request lookup", async t => {
  const { db } = await fixture(t);
  const headers = new Headers();
  for (let i = 0; i < 8; i++) assert.equal(await checkLimit(db, headers, "login"), true);
  assert.equal(await checkLimit(db, headers, "login"), false);
  assert.equal(await checkLimit(db, headers, "lookup"), true);
});

test("public route rejects cross-site, large and malformed submissions before storage", async () => {
  for (const [origin, body, status] of [
    ["https://elsewhere.test", "{}", 403],
    ["https://gm.test", "x".repeat(13000), 413],
    ["https://gm.test", "bad", 400],
  ] as const) {
    const result = await POST(new Request("https://gm.test/api/requests", {
      method: "POST", body, headers: { origin, host: "gm.test", "content-type": "application/json" },
    }));
    assert.equal(result.status, status);
  }
});

test("an unconfigured serverless deployment never accepts requests into local storage", async (t) => {
  const previous = process.env;
  process.env = { ...previous, VERCEL: "1" };
  t.after(() => { process.env = previous; });
  delete process.env.TURSO_DATABASE_URL;
  delete process.env.TURSO_AUTH_TOKEN;
  const request = () => new Request("https://gm.test/api/requests", {
    method: "POST", headers: { "content-type": "application/json" }, body: "{}",
  });
  delete process.env.GM_ADMIN_PASSWORD;
  assert.equal((await POST(request())).status, 503);
  process.env.GM_ADMIN_PASSWORD = randomBytes(24).toString("hex");
  const result = await statusPOST(request());
  assert.equal(result.status, 503);
  assert.equal(result.headers.get("cache-control"), "no-store");
  assert.doesNotMatch(await result.text(), /TURSO|GM_ADMIN_PASSWORD|database/i);
});
