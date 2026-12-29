import { customerFields } from "./request-fields";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test, type TestContext } from "node:test";
import { createClient } from "@libsql/client";
import { PDFDocument } from "pdf-lib";
import { defaultTrip, malaysiaToday, withDuration } from "../src/lib/rental";
import { initialize } from "../src/lib/server/database";
import { readEdit, saveEdit } from "../src/lib/server/booking-edit";
import { addManualBooking, addRequest, changeStatus } from "../src/lib/server/requests";
import { readPayments, recordPayment } from "../src/lib/server/payments";
import { documentData } from "../src/lib/server/pdf/data";
import { renderDocument } from "../src/lib/server/pdf/render";

async function setup(t: TestContext) {
  const db = await initialize(createClient({ url: "file::memory:" }));
  t.after(() => db.close());
  const details = { requestId: randomUUID(), vehicleId: "v1", revision: 0, trip: defaultTrip(new Date(Date.now() + 86_400_000)), source: "WhatsApp",
    name: "Aina Lim 林美玲", phone: "0123456789", email: "private@example.test", notes: "Internal memo", addOnIds: ["a1"] };
  const { reference } = await addManualBooking(db, details);
  async function pay(kind: string, amount: string) {
    const { version } = await readPayments(db, reference);
    return recordPayment(db, { reference, requestId: randomUUID(), version, kind, amount,
      method: "Cash", paidOn: malaysiaToday(), note: "Internal payment note" });
  }
  return { db, details, reference, pay };
}

test("invoices use live quote, payments and separate security without exposing contact details or notes", async t => {
  const { db, reference, pay, details } = await setup(t);
  const { version } = await readPayments(db, reference);
  const first = await documentData(db, reference, "invoice", version);
  assert.equal(first.number, "INV-" + reference.slice(3));
  assert.equal(first.booking.summary.balance, 40500);
  assert.equal(first.extraCharge, 4500);
  assert.equal(first.rental, 36000);
  await assert.rejects(documentData(db, reference, "receipt"), { status: 409 });
  await pay("advance", "40.50");
  await pay("security", "50");
  await assert.rejects(documentData(db, reference, "invoice", version), { status: 409 });
  const { booking } = await readEdit(db, reference);
  await saveEdit(db, { reference, version: booking.version, vehicleId: booking.vehicleId, revision: 0,
    trip: withDuration(booking.trip, 4) });
  const revised = await documentData(db, reference, "invoice");
  assert.equal(revised.days, 4);
  assert.equal(revised.booking.summary.balance, 49950);
  assert.equal(revised.booking.summary.held, 5000);
  assert.equal(revised.number, first.number);
  assert.deepEqual(revised.entries, []);
  const receipt = await documentData(db, reference, "receipt");
  assert.deepEqual(receipt.entries.map(e => e.amount).sort((a, b) => a - b), [4050, 5000]);
  for (const data of [revised, receipt]) {
    for (const secret of [details.phone, details.email, details.notes, "Internal payment note", details.requestId]) {
      assert.ok(!JSON.stringify(data).includes(secret));
    }
    const doc = await PDFDocument.load(await renderDocument(data));
    assert.equal(doc.getPageCount(), 1);
    assert.equal(doc.getAuthor(), "GM Car Rental");
    assert.ok(doc.getTitle()?.includes(data.number));
  }
});

test("closed bookings retain a cumulative payment receipt with refunds, but no payable invoice", async t => {
  const { db, reference, pay } = await setup(t);
  await pay("rental", "120");
  await pay("security", "90");
  assert.equal(await changeStatus(db, reference, "cancelled"), "updated");
  await pay("refund", "120");
  await pay("release", "90");
  await assert.rejects(documentData(db, reference, "invoice"), { status: 409 });
  const receipt = await documentData(db, reference, "receipt");
  assert.equal(receipt.entries.length, 4);
  assert.equal(receipt.booking.summary.paid + receipt.booking.summary.held, 0);
  assert.equal(receipt.number, "RCT-" + reference.slice(3) + "-04");
  const long = { ...receipt, entries: Array(12).fill(receipt.entries).flat() };
  const doc = await PDFDocument.load(await renderDocument(long));
  assert.ok(doc.getPageCount() >= 3);
});

test("unknown and unconfirmed requests do not produce documents", async t => {
  const { db } = await setup(t);
  const { reference } = await addRequest(db, { name: "Pending renter", trip: defaultTrip(), vehicleId: "v3",
    requestId: randomUUID(), revision: 0, phone: "0000000000", ...customerFields });
  await assert.rejects(documentData(db, "broken", "invoice"), { status: 400 });
  await assert.rejects(documentData(db, "GM-000000000000", "receipt"), { status: 404 });
  await assert.rejects(documentData(db, reference, "invoice"), { status: 409 });
  await changeStatus(db, reference, "declined");
  await assert.rejects(documentData(db, reference, "receipt"), { status: 409 });
});
