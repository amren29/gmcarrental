import { settleForPickup } from "./pickup-payments";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test, type TestContext } from "node:test";
import { createClient } from "@libsql/client";
import { defaultTrip, withDuration } from "../src/lib/rental";
import { previewEdit, readEdit, saveEdit } from "../src/lib/server/booking-edit";
import { documentData } from "../src/lib/server/pdf/data";
import { renderDocument } from "../src/lib/server/pdf/render";
import { initialize } from "../src/lib/server/database";
import { addManualBooking, recordHandover } from "../src/lib/server/requests";

async function fixture(t: TestContext) {
  const db = createClient({ url: "file::memory:" });
  t.after(() => db.close());
  await initialize(db);
  await db.execute(`UPDATE site_settings SET details=json_set(details,
    '$.locations[0].pickupFee',15,'$.locations[0].returnFee',25,
    '$.locations[0].operatingHours','24 hours')`);
  const trip = withDuration({ ...defaultTrip(), pickupTime: "03:00" }, 2);
  const manual = { name: "Test customer", phone: "0123456789", requestId: randomUUID(),
    vehicleId: "v1", revision: 0, trip, source: "WhatsApp", rentalOverride: 200, depositOverride: 0,
    destination: "Lahad Datu", purpose: "Work", outsideSandakan: true, settingsRevision: 0, addOnIds: [] };
  const { reference } = await addManualBooking(db, manual, true);
  const read = async () => (await readEdit(db, reference)).booking;
  const booking = await read();
  const edit = { reference, version: booking.version, vehicleId: booking.vehicleId, revision: 0, trip };
  return { db, booking, read, edit };
}

test("a manual rental keeps fixed fees and agreed hours after the location is disabled and repriced", async t => {
  const { db, booking, read, edit } = await fixture(t);
  assert.equal(booking.quote.total, 340);
  await db.execute(`UPDATE site_settings SET revision=revision+1, details=json_set(details,
    '$.locations[0].pickupFee',100,'$.locations[0].returnFee',100,
    '$.locations[0].name','Changed stop','$.locations[0].active',json('false'),
    '$.locations[0].operatingHours','8:00 AM - 6:00 PM')`);
  const extended = { ...edit, trip: withDuration(edit.trip, 3) };
  const { quote } = await previewEdit(db, extended);
  assert.deepEqual(quote, {
    rental: 320, extras: 0, days: 3, deposit: 0, pickupFee: 15, returnFee: 25, outsideFee: 150, total: 510,
  });
  const updated = await saveEdit(db, extended);
  assert.equal(updated.booking.pickupLocation, booking.pickupLocation);
  assert.equal(updated.booking.returnLocation, booking.returnLocation);
  assert.equal(updated.booking.destination, "Lahad Datu");
  assert.equal(updated.booking.purpose, "Work");
  assert.deepEqual((await read()).quote, quote);
});

test("changing travel plans enforces the minimum duration and locks them after pickup", async t => {
  const { db, booking, read, edit } = await fixture(t);
  const oneDay = { ...edit, trip: withDuration(edit.trip, 1) };
  await assert.rejects(saveEdit(db, oneDay), { status: 400 });
  await assert.rejects(saveEdit(db, { ...edit, destination: "A".repeat(121) }), { status: 400 });
  assert.deepEqual(await read(), booking);
  const saved = await saveEdit(db, { ...oneDay, outsideSandakan: false, destination: "Sandakan",
    purpose: "Visit", rentalOverride: 100 }, true);
  assert.equal(saved.booking.quote.total, 140);
  assert.equal(saved.booking.quote.outsideFee, undefined);
  assert.equal(saved.booking.destination, "Sandakan");
  await settleForPickup(db, edit.reference);
  assert.equal(await recordHandover(db, edit.reference, "pickup", { early: true, odometer: 100, fuel: 80 }), "updated");
  const version = (await read()).version;
  await assert.rejects(saveEdit(db, { ...edit, version, outsideSandakan: true }), { status: 400 });
  const extended = await saveEdit(db, { ...edit, version });
  assert.equal(extended.booking.quote.total, 260);
  assert.equal(extended.booking.purpose, "Visit");
});

test("the customer invoice itemises fixed location charges and outside travel in sen", async t => {
  const { db, booking } = await fixture(t);
  const invoice = await documentData(db, booking.reference, "invoice");
  assert.equal(invoice.rental, 20_000);
  assert.equal(invoice.pickupFee, 1_500);
  assert.equal(invoice.returnFee, 2_500);
  assert.equal(invoice.outsideFee, 10_000);
  assert.equal(invoice.booking.summary.total, invoice.rental + invoice.pickupFee + invoice.returnFee + invoice.outsideFee);
  assert.equal(Buffer.from(await renderDocument(invoice)).subarray(0, 5).toString(), "%PDF-");
});
