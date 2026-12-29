import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { createClient } from "@libsql/client";
import { defaultTrip, withDuration } from "../src/lib/rental";
import { requiresOutside, needsAreaReview } from "../src/lib/travel-area";
import { previewEdit, readEdit, saveEdit } from "../src/lib/server/booking-edit";
import { initialize } from "../src/lib/server/database";
import { addManualBooking, addRequest, changeStatus, listRequests } from "../src/lib/server/requests";
import { customerFields } from "./request-fields";

async function fixture(t: TestContext) {
  const db = await initialize(createClient({ url: "file::memory:" }));
  t.after(() => db.close());
  const request = { ...customerFields, name: "Test renter", phone: "0120008245", requestId: randomUUID(),
    vehicleId: "v1", revision: 0, trip: withDuration(defaultTrip(), 3) };
  return { db, request };
}

test("match complete place names, mixed routes and common abbreviations without matching local businesses", () => {
  for (const name of ["kk", "K.K.", "ＫＫ", "Kota Kinabalu", "KotaKinabalu", "KKIA", "BKI airport",
    "Sandakan > KUNDASANG > Ranau", "Sandakan / Lahad-Datu", "Kota Belud", "Tawau", "Sukau", "Kinabatangan",
    "Semporna", "Beluran", "outside Sandakan", "Luar Sandakan", "SDK ke KK", "亚庇"]) {
    assert.equal(requiresOutside(name), true, name);
  }
  for (const name of [undefined, "", "Sandakan", "SDK", "Sepilok", "KK Super Mart Sandakan", "Bakkara", "Kota",
    "Sibuga", "Sandakan Airport (SDK)", "Klinik Kesihatan Sandakan"]) {
    assert.equal(requiresOutside(name), false, name);
  }
  assert.ok(needsAreaReview({ destination: "Kota Kinablau", outsideSandakan: false }));
  assert.ok(!needsAreaReview({ destination: "Sepilok", outsideSandakan: false }));
  assert.ok(!needsAreaReview({ destination: "Other", outsideSandakan: true }));
});

test("public and manual bookings cannot submit a local rate for a known outside destination", async t => {
  const { db, request } = await fixture(t);
  const manual = { name: request.name, phone: request.phone, requestId: randomUUID(), trip: request.trip,
    vehicleId: "v1", revision: 0, source: "WhatsApp", destination: "KK", addOnIds: [] };
  const wrong = { status: 400, message: /outside Sandakan/i };
  await assert.rejects(addRequest(db, { ...request, destination: "Sandakan to KK" }), wrong);
  await assert.rejects(addManualBooking(db, manual), wrong);
  await assert.rejects(addManualBooking(db, { ...manual, outsideSandakan: true, trip: withDuration(request.trip, 1) }), wrong);
  const { reference } = await addManualBooking(db, { ...manual, outsideSandakan: true });
  const { booking } = await readEdit(db, reference);
  assert.equal(booking.quote.total, 510);
  const edit = { reference, version: booking.version, vehicleId: "v1", revision: 0, trip: request.trip, outsideSandakan: false };
  await assert.rejects(previewEdit(db, edit), wrong);
  await assert.rejects(saveEdit(db, edit), wrong);
  const local = { ...edit, destination: "Sepilok" };
  assert.equal((await previewEdit(db, local)).quote?.total, 360);
  assert.equal((await saveEdit(db, local)).booking.quote.total, 360);
});

test("a pre-existing underpriced request must be corrected before staff can confirm", async t => {
  const { db, request } = await fixture(t);
  const { reference } = await addRequest(db, request);
  await db.execute("UPDATE rental_requests SET details=json_set(details, '$.destination','KK')");
  assert.equal(await changeStatus(db, reference, "confirmed"), "area");
  assert.equal((await listRequests("all", 1, db, reference)).items[0].status, "pending");
  const { booking } = await readEdit(db, reference);
  const edit = { reference, version: booking.version, vehicleId: "v1", revision: 0, trip: request.trip, outsideSandakan: true };
  assert.equal((await saveEdit(db, edit)).booking.quote.outsideFee, 150);
  assert.equal(await changeStatus(db, reference, "confirmed"), "updated");
});
