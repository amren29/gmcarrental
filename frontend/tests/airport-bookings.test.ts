import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { createClient } from "@libsql/client";
import { defaultTrip, malaysiaToday, tripQuery, withDuration } from "../src/lib/rental";
import { previewEdit, readEdit, saveEdit } from "../src/lib/server/booking-edit";
import { decideTripChange, editCustomerTrip } from "../src/lib/server/customer-trip";
import { initialize } from "../src/lib/server/database";
import { documentData } from "../src/lib/server/pdf/data";
import { readPayments, recordPayment } from "../src/lib/server/payments";
import { addManualBooking, addRequest, changeStatus, listRequests, recordHandover, trackRequest } from "../src/lib/server/requests";
import { getSchedule } from "../src/lib/server/schedule";
import { customerFields } from "./request-fields";

const near = { lat: 5.893, lng: 118.063, label: "Hotel lobby" };
const far = { lat: 5.837, lng: 118.118, label: "Hotel lobby" };
const drop = { lat: 5.842, lng: 118.117, label: "Mall entrance" };

async function fixture(t: TestContext) {
  const db = await initialize(createClient({ url: "file::memory:" }));
  t.after(() => db.close());
  await db.execute(`UPDATE site_settings SET details=json_set(details,
    '$.airportPickupFee',30, '$.locations[0].pickupFee',8, '$.locations[0].returnFee',12)`);
  const request = { ...customerFields, requestId: randomUUID(), vehicleId: "v1", revision: 0,
    name: "Test renter", phone: "0120008245", trip: { ...defaultTrip(), pickupPin: far, returnPin: drop } };
  const read = async (ref: string) => (await listRequests("all", 1, db, ref)).items[0];
  return { db, request, read };
}

test("custom stops are priced once per leg and their labels and coordinates require the matching phone", async t => {
  const { db, request, read } = await fixture(t);
  const saved = await addRequest(db, request);
  const { reference } = saved;
  assert.deepEqual(await trackRequest(db, { reference }), { reference, status: "pending" });
  await assert.rejects(trackRequest(db, { reference, phone: "0121234567" }), { status: 404 });
  const tracked = await trackRequest(db, { reference, phone: request.phone });
  assert.ok("trip" in tracked);
  assert.deepEqual(tracked.trip.pickupPin, far);
  assert.match(tracked.pickupLocation, /Hotel lobby/);
  assert.deepEqual(tracked.trip.returnPin, drop);
  assert.match(tracked.returnLocation, /Mall entrance/);
  assert.doesNotMatch(tripQuery(tracked.trip), /pickupPin|returnPin|Hotel|Mall|5\.837|118\.118|5\.842|118\.117/);
  const booking = await read(reference);
  assert.deepEqual(booking.trip, tracked.trip);
  assert.equal(booking.pickupLocation, tracked.pickupLocation);
  assert.equal(booking.returnLocation, tracked.returnLocation);
  assert.deepEqual(booking.quote, { days: 3, rental: 360, deposit: 300, extras: 0, pickupFee: 30, returnFee: 30, total: 420 });
  await db.execute("UPDATE site_settings SET revision=1, details=json_set(details, '$.airportPickupFee',50)");
  assert.deepEqual(await addRequest(db, request), saved);
  await assert.rejects(addRequest(db, { ...request, requestId: randomUUID() }), { status: 409 });
  await changeStatus(db, reference, "confirmed");
  const events = (await getSchedule(new Date(), db)).upcoming.filter(event => event.reference === reference);
  assert.deepEqual(events.map(event => event.pin), [far, drop]);
  const invoice = await documentData(db, reference, "invoice");
  assert.equal(invoice.pickupFee, 3000);
  assert.equal(invoice.returnFee, 3000);
  assert.equal(invoice.booking.summary.total, 42000);
});

test("the booking boundary rejects invalid pins, mismatched stop IDs and client prices or distances", async t => {
  const { db, request } = await fixture(t);
  for (const pickupPin of [
    { ...far, lat: 91 }, { ...far, lng: Infinity }, { ...far, lat: 0, lng: 0 },
    { ...far, lat: "5.837" }, { ...far, label: " x " }, { ...far, label: "x".repeat(91) },
    { ...far, label: "Hotel\nEntrance" }, { ...far, label: "Hotel\u200bLobby" },
    { ...far, pickupFee: 0 }, { ...far, distanceKm: 0 }, null,
  ]) {
    await assert.rejects(addRequest(db, { ...request, trip: { ...request.trip, pickupPin } }), { status: 400 });
    await assert.rejects(addRequest(db, { ...request, trip: { ...request.trip, returnPin: pickupPin } }), { status: 400 });
  }
  await assert.rejects(addRequest(db, { ...request, trip: { ...request.trip, pickup: "9" } }), { status: 400 });
  await assert.rejects(addRequest(db, { ...request, trip: { ...request.trip, return: "9" } }), { status: 400 });
  await db.execute("UPDATE site_settings SET details=json_remove(details, '$.airportPickupFee')");
  await assert.rejects(addRequest(db, { ...request, trip: { ...request.trip, returnPin: near } }), { status: 400 });
  await assert.rejects(addRequest(db, { ...request, trip: { ...request.trip, pickupPin: near } }), { status: 400 });
  assert.deepEqual((await listRequests("all", 1, db)).items, []);
});

test("moving a pin reprices the trip only after a matching review and staff approval", async t => {
  const { db, request, read } = await fixture(t);
  const originalTrip = { ...request.trip, pickupPin: near };
  const { reference } = await addRequest(db, { ...request, trip: originalTrip });
  assert.equal(await changeStatus(db, reference, "confirmed"), "updated");
  const auth = { reference, phone: request.phone };
  const editor = await editCustomerTrip(db, { ...auth, action: "open" });
  assert.ok("version" in editor);
  const review = { ...auth, version: editor.version, action: "review", destination: request.destination,
    vehicleId: request.vehicleId, outsideSandakan: false, trip: request.trip };
  await assert.rejects(editCustomerTrip(db, { ...review, trip: originalTrip }), /Change at least one/);
  const preview = await editCustomerTrip(db, review);
  assert.ok("reviewId" in preview && preview.quote);
  assert.equal(preview.quote.pickupFee, 30);
  const save = { ...review, action: "save", reviewId: preview.reviewId, termsAccepted: true };
  await assert.rejects(editCustomerTrip(db, { ...save, trip: { ...request.trip, pickupPin: { ...far, lat: 5.836 } } }),
    { status: 409 });
  await editCustomerTrip(db, save);
  const original = await read(reference);
  assert.deepEqual(original.trip.pickupPin, near);
  assert.equal(original.quote.pickupFee, undefined);
  assert.equal(original.payment?.balance, 39000);
  assert.deepEqual(original.proposedTrip?.trip.pickupPin, far);
  assert.equal(await decideTripChange(db, reference, original.proposedTrip!.id, "approve"), "approved");
  const approved = await read(reference);
  assert.deepEqual(approved.trip.pickupPin, far);
  assert.deepEqual(approved.quote, preview.quote);
  assert.equal(approved.payment?.balance, 42000);
});

test("a pending rental keeps an unchanged pin fee after a rate edit and can return to a listed pickup", async t => {
  const { db, request, read } = await fixture(t);
  const { reference } = await addRequest(db, request);
  await db.execute("UPDATE site_settings SET revision=1, details=json_set(details, '$.airportPickupFee',60)");
  const auth = { reference, phone: request.phone };
  const editor = await editCustomerTrip(db, { ...auth, action: "open" });
  assert.ok("version" in editor);
  const review = { ...auth, version: editor.version, action: "review", vehicleId: request.vehicleId,
    destination: request.destination, outsideSandakan: false };
  const extension = await editCustomerTrip(db, { ...review, trip: withDuration(request.trip, 4) });
  assert.ok("reviewId" in extension && extension.quote);
  assert.equal(extension.quote.pickupFee, 30);
  assert.equal(extension.quote.returnFee, 30);
  const moved = await editCustomerTrip(db, { ...review, trip: { ...request.trip, returnPin: far } });
  assert.ok("reviewId" in moved && moved.quote);
  assert.equal(moved.quote.pickupFee, 30);
  assert.equal(moved.quote.returnFee, 60);
  const trip = defaultTrip();
  const preview = await editCustomerTrip(db, { ...review, trip });
  assert.ok("reviewId" in preview && preview.quote);
  assert.equal(preview.quote.pickupFee, undefined);
  await editCustomerTrip(db, { ...review, trip, action: "save", reviewId: preview.reviewId, termsAccepted: true });
  const after = await read(reference);
  assert.equal(after.trip.pickupPin, undefined);
  assert.equal(after.trip.returnPin, undefined);
  assert.equal(after.pickupLocation, "Sandakan Airport (SDK)");
  assert.equal(after.quote.total, 360);
});

test("an unpaid airport fee blocks handover even after rental and security payments", async t => {
  const { db, request, read } = await fixture(t);
  const { reference } = await addRequest(db, request);
  assert.equal(await changeStatus(db, reference, "confirmed"), "updated");
  async function pay(kind: "rental" | "security", amount: string) {
    const { version } = await readPayments(db, reference);
    await recordPayment(db, { reference, requestId: randomUUID(), version, kind, amount,
      method: "Cash", paidOn: malaysiaToday() });
  }
  const pickup = { odometer: 110, fuel: 90, early: true };
  await pay("security", "300");
  await pay("rental", "390");
  assert.equal(await recordHandover(db, reference, "pickup", pickup), "payment");
  await pay("rental", "30");
  assert.equal(await recordHandover(db, reference, "pickup", pickup), "updated");
  assert.equal(await recordHandover(db, reference, "return", { odometer: 145, fuel: 90 }), "updated");
  const returned = await read(reference);
  assert.equal(returned.status, "returned");
  assert.deepEqual(returned.trip, request.trip);
});

test("staff bookings enforce map prices and lock pickup pins and fees during calendar edits", async t => {
  const { db, request } = await fixture(t);
  const { name, phone, requestId, trip, vehicleId, revision, addOnIds } = request;
  const manual = { name, phone, requestId, trip, vehicleId, revision, addOnIds, source: "WhatsApp" };
  const { reference } = await addManualBooking(db, manual);
  const { booking } = await readEdit(db, reference);
  assert.deepEqual(booking.trip.pickupPin, far);
  assert.equal(booking.quote.pickupFee, 30);
  await db.execute("UPDATE site_settings SET revision=1, details=json_remove(details, '$.airportPickupFee')");
  const edit = { reference, vehicleId, revision, version: booking.version, trip: withDuration(trip, 4) };
  for (const pickupPin of [near, undefined, { ...far, label: "New address" }]) {
    await assert.rejects(saveEdit(db, { ...edit, trip: { ...edit.trip, pickupPin } }), { status: 400 });
  }
  for (const returnPin of [near, undefined, { ...drop, label: "Other entrance" }]) {
    await assert.rejects(saveEdit(db, { ...edit, trip: { ...edit.trip, returnPin } }), { status: 400 });
  }
  const { quote } = await previewEdit(db, edit);
  assert.equal(quote?.pickupFee, 30);
  assert.equal(quote?.returnFee, 30);
  assert.equal(quote?.total, 540);
  const saved = await saveEdit(db, edit);
  assert.deepEqual(saved.booking.trip.pickupPin, far);
  assert.deepEqual(saved.booking.trip.returnPin, drop);
  assert.deepEqual(saved.booking.quote, quote);
});
