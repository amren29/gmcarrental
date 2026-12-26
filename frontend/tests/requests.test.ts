import { randomUUID, randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { createClient } from "@libsql/client";
import { ADD_ONS, VEHICLES } from "../src/lib/catalogue";
import { defaultTrip, estimate } from "../src/lib/rental";
import { initialize } from "../src/lib/server/database";
import { getUnavailableVehicleIds } from "../src/lib/server/availability";
import { addRequest, changeStatus, listRequests, lookupStatus } from "../src/lib/server/requests";
import { checkLimit, issueSession, revokeSession, validSession } from "../src/lib/server/security";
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
    trip: defaultTrip(),
    addOnIds: [ADD_ONS[0].id],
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
  assert.deepEqual(items[0].quote, estimate(car, request.trip, request.addOnIds));
  assert.deepEqual(items[0].extras, [ADD_ONS[0].name]);
});

test("unknown data, fake prices, malformed contacts and unavailable trips are rejected", async t => {
  const { db, request } = await fixture(t);
  for (const overrides of [
    { name: " " }, { email: "x" }, { phone: "01234" }, { requestId: "bad" },
    { vehicleId: "unknown" }, { total: 1 }, { status: "confirmed" },
    { addOnIds: ["fake"] }, { addOnIds: [...request.addOnIds, ...request.addOnIds] },
    { trip: { ...request.trip, return: "unknown" } },
    { trip: { ...request.trip, pickupDate: "2001-01-01" } },
    { trip: { ...request.trip, returnDate: request.trip.pickupDate } },
  ]) {
    await assert.rejects(addRequest(db, { ...request, ...overrides }), { status: 400 });
  }
  assert.equal((await listRequests("all", 1, db)).items.length, 0);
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

test("status lookup requires both fields and never returns personal data", async t => {
  const { db, request } = await fixture(t);
  const { reference } = await addRequest(db, request);
  await changeStatus(db, reference, "confirmed");
  assert.deepEqual(await lookupStatus(db, { reference: reference.toLowerCase(), phone: "0120001111" }),
    { reference, status: "confirmed" });
  await assert.rejects(lookupStatus(db, { reference, phone: "0120001112" }), { status: 404 });
  await assert.rejects(lookupStatus(db, { reference: "GM-000000000000", phone: request.phone }), { status: 404 });
});

test("session tokens are revocable, expire and become invalid when the password changes", async t => {
  const { db } = await fixture(t);
  const password = randomBytes(24).toString("hex");
  assert.equal(await issueSession(db, "wrong", password), null);
  const token = await issueSession(db, password, password);
  assert.ok(token);
  assert.equal(await validSession(db, token, password), true);
  assert.equal(await validSession(db, token, password + "changed"), false);
  await revokeSession(db, token, password);
  assert.equal(await validSession(db, token, password), false);
  const another = await issueSession(db, password, password);
  assert.ok(another);
  await db.execute("UPDATE staff_sessions SET expires = 0");
  assert.equal(await validSession(db, another, password), false);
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
