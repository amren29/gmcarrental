import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { createClient } from "@libsql/client";
import { defaultTrip, malaysiaToday, withDuration } from "../src/lib/rental";
import { getUnavailableVehicleIds } from "../src/lib/server/availability";
import { decideTripChange, editCustomerTrip } from "../src/lib/server/customer-trip";
import { initialize } from "../src/lib/server/database";
import { readPayments, recordPayment } from "../src/lib/server/payments";
import { addRequest, changeStatus, listRequests, recordHandover, trackRequest } from "../src/lib/server/requests";
import { tripChangeMessage } from "../src/lib/whatsapp";
import { customerFields } from "./request-fields";

async function fixture(t: TestContext, confirmed = false) {
  const db = await initialize(createClient({ url: "file::memory:" }));
  t.after(() => db.close());
  const request = { requestId: randomUUID(), ...customerFields, vehicleId: "v1", revision: 0, trip: defaultTrip(),
    name: "Private Renter", notes: "Personal notes", phone: "0120008245" };
  const { reference } = await addRequest(db, request);
  if (confirmed) await changeStatus(db, reference, "confirmed");
  const auth = { reference, phone: request.phone };
  const open = { ...auth, action: "open" };
  const options = await editCustomerTrip(db, open);
  assert.ok("version" in options);
  assert.doesNotMatch(JSON.stringify(options), /Personal notes|Private Renter|0120008245|@example|Family visit/);
  const review = { ...auth, action: "review", version: options.version, vehicleId: "v3",
    trip: withDuration({ ...request.trip, return: "9" }, 4), destination: "Tawau", outsideSandakan: true };
  const preview = await editCustomerTrip(db, review);
  assert.ok("reviewId" in preview && preview.quote);
  assert.equal(preview.quote.total, 540);
  const save = { ...review, action: "save", reviewId: preview.reviewId, termsAccepted: true };
  const current = async () => (await listRequests("all", 1, db, reference)).items[0];
  return { db, reference, auth, current, request, open, review, save };
}

test("edits require a matching phone, reviewed itinerary, terms, and a server quote", async t => {
  const { db, current, open, review, save } = await fixture(t);
  for (const action of [open, review, save]) {
    await assert.rejects(editCustomerTrip(db, { ...action, phone: "0120008278" }), { status: 404 });
    await assert.rejects(editCustomerTrip(db, { ...action, phone: undefined }), { status: 400 });
  }
  for (const invalid of [{ termsAccepted: false }, { rentalOverride: 0 }, { quote: { total: 0 } }, { status: "confirmed" }]) {
    await assert.rejects(editCustomerTrip(db, { ...save, ...invalid }), { status: 400 });
  }
  await assert.rejects(editCustomerTrip(db, { ...review, trip: withDuration(review.trip, 1) }), { status: 400 });
  await assert.rejects(editCustomerTrip(db, { ...save, destination: "Another destination" }), { status: 409 });
  await db.execute("UPDATE fleet_cars SET revision = revision + 1 WHERE id = 'v3'");
  await assert.rejects(editCustomerTrip(db, save), { status: 409 });
  assert.equal((await current()).vehicleId, "v1");
});

test("pending edits preserve the reference and prevent stale confirmation or competing edits", async t => {
  const { db, current, reference, save } = await fixture(t);
  await editCustomerTrip(db, save);
  const after = await current();
  assert.equal(after.reference, reference);
  assert.equal(after.quote.total, 540);
  assert.equal(after.status, "pending");
  assert.equal(after.notes, "Personal notes");
  assert.equal(after.purpose, customerFields.purpose);
  assert.deepEqual(await getUnavailableVehicleIds(save.trip, db), []);
  await assert.rejects(editCustomerTrip(db, save), { status: 409 });
  assert.equal(await changeStatus(db, reference, "confirmed", ""), "stale");
  assert.equal(await changeStatus(db, reference, "confirmed", after.customerEditId), "updated");
  assert.deepEqual(await getUnavailableVehicleIds(save.trip, db), ["v3"]);
});

test("availability is rechecked at save and the original request remains intact", async t => {
  const { db, request, save, current } = await fixture(t);
  const second = await addRequest(db, { ...request, requestId: randomUUID(), vehicleId: save.vehicleId });
  await changeStatus(db, second.reference, "confirmed");
  await assert.rejects(editCustomerTrip(db, save), { status: 409 });
  assert.equal((await current()).vehicleId, request.vehicleId);
});

test("staff approval swaps the reservation once and retains all payments", async t => {
  const { db, auth, reference, current, save } = await fixture(t, true);
  const { version } = await readPayments(db, reference);
  await recordPayment(db, { reference, requestId: randomUUID(), version, kind: "advance", amount: "50",
    method: "Cash", paidOn: malaysiaToday(), note: "" });
  await editCustomerTrip(db, save);
  const before = await current();
  const proposalId = before.proposedTrip!.id;
  assert.equal(before.quote.total, 360);
  assert.deepEqual(await getUnavailableVehicleIds(save.trip, db), ["v1"]);
  assert.deepEqual(await trackRequest(db, { reference }), { reference, status: "confirmed" });
  assert.equal((await listRequests("changes", 1, db)).items.length, 1);
  await assert.rejects(editCustomerTrip(db, save), { status: 409 });
  assert.equal(await decideTripChange(db, reference, randomUUID(), "approve"), "stale");
  assert.equal(await decideTripChange(db, reference, proposalId, "approve"), "approved");
  assert.equal(await decideTripChange(db, reference, proposalId, "approve"), "stale");
  const approved = await current();
  assert.equal(approved.payment?.balance, 49000);
  const draft = tripChangeMessage(approved, proposalId);
  assert.ok(draft);
  assert.match(draft, /approved.*change/i);
  assert.match(draft, /Perodua Myvi/);
  assert.match(draft, /Tawau/);
  assert.match(draft, /Rental total · RM\s*540/);
  assert.match(draft, /Rental paid · RM 50\.00/);
  assert.match(draft, /Rental balance · RM 490\.00/);
  assert.doesNotMatch(draft, /Personal notes|Private Renter|0120008245|@example|Family visit/);
  assert.equal(tripChangeMessage(approved, randomUUID()), null);
  assert.equal(tripChangeMessage({ ...approved, proposedTrip: before.proposedTrip }, proposalId), null);
  assert.equal(tripChangeMessage({ ...approved, status: "cancelled" }, proposalId), null);
  assert.equal(tripChangeMessage({ ...approved, changeOutcome: "replaced" }, proposalId), null);
  assert.equal(tripChangeMessage(approved, proposalId, Date.parse(approved.trip.returnDate + "T" + approved.trip.returnTime + ":00+08:00")), null);
  assert.equal(JSON.stringify(await trackRequest(db, auth)).includes(proposalId), false);
  assert.equal((await current()).quote.total, 540);
  assert.equal((await listRequests("changes", 1, db)).items.length, 0);
  assert.deepEqual(await getUnavailableVehicleIds(save.trip, db), ["v3"]);
  assert.match(JSON.stringify(await trackRequest(db, auth)), /"changeOutcome":"approved"/);
});

test("a conflict at staff review cannot release the original reservation and staff can decline", async t => {
  const { db, request, current, reference, save } = await fixture(t, true);
  await editCustomerTrip(db, save);
  const id = (await current()).proposedTrip!.id;
  const other = await addRequest(db, { ...request, requestId: randomUUID(), vehicleId: "v3" });
  await changeStatus(db, other.reference, "confirmed");
  assert.equal(await decideTripChange(db, reference, id, "approve"), "conflict");
  assert.equal(await decideTripChange(db, reference, id, "decline"), "rejected");
  const after = await current();
  assert.equal(after.changeOutcome, "declined");
  const draft = tripChangeMessage(after, id);
  assert.ok(draft);
  assert.match(draft, /declined.*change/i);
  assert.match(draft, /original booking remains confirmed/i);
  assert.match(draft, /Toyota Vios/);
  assert.match(draft, /Rental total · RM\s*360/);
  assert.doesNotMatch(draft, /Tawau|Myvi|RM\s*540|Personal notes/);
  assert.equal(after.vehicleId, request.vehicleId);
  assert.deepEqual(after.trip, request.trip);
  assert.equal(after.proposedTrip, undefined);
});

test("unavailable states cannot be modified through the customer editor", async t => {
  const { db, current, reference, open, save } = await fixture(t, true);
  await editCustomerTrip(db, save);
  const id = (await current()).proposedTrip!.id;
  assert.equal(await recordHandover(db, reference, "pickup", { early: true, odometer: 900, fuel: 75 }), "updated");
  assert.equal(await decideTripChange(db, reference, id, "approve"), "stale");
  await assert.rejects(editCustomerTrip(db, open), { status: 409 });
  assert.equal(await recordHandover(db, reference, "return", { odometer: 990, fuel: 70 }), "updated");
  await assert.rejects(editCustomerTrip(db, open), { status: 409 });
  assert.equal((await current()).vehicleId, "v1");
});
