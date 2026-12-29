import { settleForPickup } from "./pickup-payments";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { createClient } from "@libsql/client";
import { defaultTrip, malaysiaToday, withDuration } from "../src/lib/rental";
import { readEdit, saveEdit } from "../src/lib/server/booking-edit";
import { decideTripChange, editCustomerTrip } from "../src/lib/server/customer-trip";
import { initialize } from "../src/lib/server/database";
import { readPayments, recordPayment } from "../src/lib/server/payments";
import { addRequest, changeStatus, listRequests, recordHandover } from "../src/lib/server/requests";
import { customerFields } from "./request-fields";

const pickup = { odometer: 43210, fuel: 66, notes: "Myvi inspection", early: true };

async function fixture(t: TestContext, confirmed = false) {
  const db = await initialize(createClient({ url: "file::memory:" }));
  t.after(() => db.close());
  const trip = defaultTrip(new Date(Date.now() + 86_400_000));
  const phone = "0120003333";
  const { reference } = await addRequest(db, { ...customerFields, name: "Test driver", phone,
    trip, revision: 0, vehicleId: "v3", requestId: randomUUID() });
  const read = async () => (await listRequests("all", 1, db, reference)).items[0];
  const edit = async (change: { trip?: typeof trip; vehicleId?: string; rentalOverride?: number }) => {
    const { booking } = await readEdit(db, reference);
    return saveEdit(db, { reference, version: booking.version, vehicleId: booking.vehicleId,
      revision: 0, trip: booking.trip, ...change });
  };
  if (confirmed) assert.equal(await changeStatus(db, reference, "confirmed", (await read()).staffVersion), "updated");
  return { db, reference, phone, trip, read, edit };
}

test("pending decisions reject unseen car and price changes, even when the customer has not edited", async t => {
  const { db, reference, read, edit } = await fixture(t);
  const initial = await read();
  assert.ok(initial.staffVersion);
  await edit({ vehicleId: "v1" });
  assert.equal(await changeStatus(db, reference, "confirmed", initial.staffVersion), "stale");
  assert.equal(await changeStatus(db, reference, "declined", initial.staffVersion), "stale");
  const swapped = await read();
  assert.equal(swapped.vehicleId, "v1");
  assert.equal(swapped.status, "pending");
  await edit({ rentalOverride: 480 });
  assert.equal(await changeStatus(db, reference, "confirmed", swapped.staffVersion), "stale");
  const revised = await read();
  assert.equal(revised.quote.total, 480);
  assert.equal(await changeStatus(db, reference, "confirmed", revised.staffVersion), "updated");
});

test("a stale tab cannot cancel or check out another car, or check in a newly extended rental", async t => {
  const { db, reference, trip, read, edit } = await fixture(t, true);
  await settleForPickup(db, reference);
  const before = await read();
  await edit({ vehicleId: "v1" });
  assert.equal(await changeStatus(db, reference, "cancelled", before.staffVersion), "stale");
  assert.equal(await recordHandover(db, reference, "pickup", pickup, before.staffVersion), "stale");
  await settleForPickup(db, reference);
  const revised = await read();
  assert.equal(revised.vehicleId, "v1");
  assert.equal(revised.status, "confirmed");
  assert.equal(revised.pickup, null);
  assert.equal(await recordHandover(db, reference, "pickup", { ...pickup, notes: "Vios" }, revised.staffVersion), "updated");
  const active = await read();
  await edit({ trip: withDuration(trip, 5) });
  const back = { odometer: 43410, fuel: 70 };
  assert.equal(await recordHandover(db, reference, "return", back, active.staffVersion), "stale");
  const extended = await read();
  assert.equal(extended.status, "active");
  assert.equal(extended.pickup?.notes, "Vios");
  assert.equal(extended.dropoff, null);
  assert.equal(await recordHandover(db, reference, "return", back, extended.staffVersion), "updated");
});

for (const decision of ["approve", "decline"]) {
  test("checkout requires a new review after customer proposes changes and staff " + decision, async t => {
    const { db, reference, trip, phone, read } = await fixture(t, true);
    await settleForPickup(db, reference);
    const original = await read();
    const auth = { reference, phone };
    const opened = await editCustomerTrip(db, { ...auth, action: "open" });
    assert.ok("version" in opened);
    const request = { ...auth, version: opened.version, vehicleId: "v1", trip, destination: "Sandakan", outsideSandakan: false };
    const review = await editCustomerTrip(db, { ...request, action: "review" });
    assert.ok("reviewId" in review);
    await editCustomerTrip(db, { ...request, action: "save", reviewId: review.reviewId, termsAccepted: true });
    const proposal = await read();
    assert.ok(proposal.proposedTrip);
    assert.equal(await recordHandover(db, reference, "pickup", pickup, original.staffVersion), "stale");
    assert.equal(await decideTripChange(db, reference, proposal.proposedTrip.id, decision),
      decision === "approve" ? "approved" : "rejected");
    assert.equal(await changeStatus(db, reference, "cancelled", original.staffVersion), "stale");
    assert.equal(await recordHandover(db, reference, "pickup", pickup, proposal.staffVersion), "stale");
    const current = await read();
    assert.equal(current.vehicleId, decision === "approve" ? "v1" : "v3");
    assert.equal(current.status, "confirmed");
  });
}

test("payment changes invalidate stale pickup and cancellation screens", async t => {
  const { db, reference, read } = await fixture(t, true);
  const before = await read();
  const details = await readPayments(db, reference);
  await recordPayment(db, { reference, version: details.version, amount: "50", paidOn: malaysiaToday(),
    method: "Cash", kind: "advance", requestId: randomUUID() });
  assert.equal(await recordHandover(db, reference, "pickup", pickup, before.staffVersion), "stale");
  assert.equal(await changeStatus(db, reference, "cancelled", before.staffVersion), "stale");
  const latest = await read();
  assert.equal(latest.payment?.paid, 5000);
  assert.equal(await changeStatus(db, reference, "cancelled", latest.staffVersion), "updated");
});
