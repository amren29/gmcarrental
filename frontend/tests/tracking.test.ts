import { settleForPickup } from "./pickup-payments";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test, type TestContext } from "node:test";
import { createClient } from "@libsql/client";
import { POST as download } from "../src/app/api/requests/document/route";
import { defaultTrip, malaysiaToday } from "../src/lib/rental";
import { initialize } from "../src/lib/server/database";
import { customerDocument } from "../src/lib/server/customer-document";
import { readPayments, recordPayment } from "../src/lib/server/payments";
import { addManualBooking, addRequest, changeStatus, recordHandover, trackRequest, withdrawRequest } from "../src/lib/server/requests";
import { customerFields } from "./request-fields";

async function fixture(t: TestContext, pending = false) {
  const db = await initialize(createClient({ url: "file::memory:" }));
  t.after(() => db.close());
  const details = {
    requestId: randomUUID(), revision: 0, vehicleId: "v3", trip: defaultTrip(new Date(Date.now() + 86_400_000)),
    name: "Private customer", phone: "+60 12 000 0042", notes: "Internal notes", addOnIds: [],
  };
  const { reference } = pending
    ? await addRequest(db, { ...details, ...customerFields })
    : await addManualBooking(db, { ...details, source: "Phone" });
  const credential = { reference, phone: "0120000042" };
  return { db, reference, credential };
}

test("tracking with a reference reveals status only and never permits cancellation or documents", async t => {
  const { db, reference, credential } = await fixture(t, true);
  assert.deepEqual(await trackRequest(db, { reference: reference.toLowerCase() }), { reference, status: "pending" });
  for (const input of [{ reference, phone: "" }, { reference, phone: "0120000043" }, { ...credential, staff: true }]) {
    await assert.rejects(trackRequest(db, input), { status: 404 });
  }
  await assert.rejects(trackRequest(db, { reference: "GM-000000000000" }), { status: 404 });
  await assert.rejects(withdrawRequest(db, { reference }), { status: 404 });
  await assert.rejects(customerDocument(db, { ...credential, type: "invoice" }), { status: 404 });
  assert.equal((await withdrawRequest(db, credential)).status, "cancelled");
  assert.deepEqual(await trackRequest(db, { reference }), { reference, status: "cancelled" });
});

test("documents require a matching phone and confirmed booking, and receipts require a payment", async t => {
  const { db, reference, credential } = await fixture(t);
  const invoice = { ...credential, type: "invoice" };
  const receipt = { ...credential, type: "receipt" };
  for (const invalid of [
    { reference, type: "invoice" }, { ...invoice, phone: "0120000043" },
    { ...invoice, type: "request" }, { ...invoice, due: "123" }, { ...invoice, reference: "GM-000000000000" },
  ]) {
    await assert.rejects(customerDocument(db, invalid), { status: 404 });
  }
  const unpaid = await trackRequest(db, credential);
  assert.ok("receiptAvailable" in unpaid && !unpaid.receiptAvailable);
  assert.doesNotMatch(JSON.stringify(unpaid), /Private customer|Internal notes|0120000042|@example|Family visit/);
  assert.equal((await customerDocument(db, invoice)).booking.reference, reference);
  await assert.rejects(customerDocument(db, receipt), { status: 409 });
  const { version } = await readPayments(db, reference);
  await recordPayment(db, {
    requestId: randomUUID(), kind: "advance", amount: "50", paidOn: malaysiaToday(), method: "Cash", reference, version,
  });
  const paid = await trackRequest(db, credential);
  assert.ok("receiptAvailable" in paid && paid.receiptAvailable);
  assert.deepEqual(await trackRequest(db, { reference }), { reference, status: "confirmed" });
  assert.equal((await customerDocument(db, receipt)).entries[0].amount, 5000);
  await assert.rejects(customerDocument(db, { ...receipt, phone: "0120000043" }), { status: 404 });
  assert.equal(await changeStatus(db, reference, "cancelled"), "updated");
  await assert.rejects(customerDocument(db, invoice), { status: 404 });
  await assert.rejects(customerDocument(db, receipt), { status: 404 });
});

test("basic status follows handovers without exposing trip dates, condition notes or amounts", async t => {
  const { db, reference, credential } = await fixture(t);
  const reading = { odometer: 2000, fuel: 90, early: true, notes: "Internal handover details" };
  await settleForPickup(db, reference);
  assert.equal(await recordHandover(db, reference, "pickup", reading), "updated");
  assert.deepEqual(await trackRequest(db, { reference }), { reference, status: "active" });
  assert.equal(await recordHandover(db, reference, "return", reading), "updated");
  assert.deepEqual(await trackRequest(db, { reference }), { reference, status: "returned" });
  assert.equal((await customerDocument(db, { ...credential, type: "invoice" })).booking.status, "returned");
});

test("the customer download endpoint blocks cross-site and malformed requests without caching", async () => {
  for (const [origin, body, status] of [
    ["https://elsewhere.test", "{}", 403],
    ["https://gm.test", "x".repeat(13000), 413],
    ["https://gm.test", "bad", 400],
  ] as const) {
    const response = await download(new Request("https://gm.test/api/requests/document", {
      method: "POST", body, headers: { origin, host: "gm.test", "content-type": "application/json" },
    }));
    assert.equal(response.status, status);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
  }
});

test("international phone prefixes are interchangeable for trip and invoice checks, with every digit verified", async t => {
  const { db, reference } = await fixture(t);
  for (const [stored, phone] of [
    ["00 82 10 1234 5678", "+82 10 1234 5678"], ["+821012345678", "00821012345678"],
    ["+60 12 000 0042", "0060120000042"], ["+123456789012345", "00123456789012345"],
  ]) {
    await db.execute({ sql: "UPDATE rental_requests SET details=json_set(details,'$.phone',?) WHERE reference=?", args: [stored, reference] });
    assert.equal((await trackRequest(db, { reference, phone })).status, "confirmed");
    assert.equal((await customerDocument(db, { reference, phone, type: "invoice" })).booking.reference, reference);
    await assert.rejects(trackRequest(db, { reference, phone: phone.slice(0, -1) + "9" }), { status: 404 });
  }
});
