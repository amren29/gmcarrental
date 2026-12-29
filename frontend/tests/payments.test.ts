import { customerFields } from "./request-fields";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test, type TestContext } from "node:test";
import { createClient } from "@libsql/client";
import { formatSen, parseSen, type PaymentKind } from "../src/lib/payments";
import { defaultTrip, malaysiaToday, withDuration } from "../src/lib/rental";
import { readEdit, saveEdit } from "../src/lib/server/booking-edit";
import { initialize } from "../src/lib/server/database";
import { listPayments, readPayments, recordPayment } from "../src/lib/server/payments";
import { addManualBooking, addRequest, changeStatus, lookupStatus, recordHandover } from "../src/lib/server/requests";

async function fixture(t: TestContext) {
  const db = createClient({ url: "file::memory:" });
  t.after(() => db.close());
  await initialize(db);
  // Three days at RM 85 plus RM 15 per day for a child seat. Security is RM 200.
  const request = { requestId: randomUUID(), vehicleId: "v3", revision: 0, trip: defaultTrip(new Date(Date.now() + 86_400_000)),
    name: "Test driver", phone: "0000000000", addOnIds: ["a1"] };
  const { reference } = await addManualBooking(db, { ...request, source: "Phone" });
  const read = () => readPayments(db, reference);
  const payment = async (kind: PaymentKind, amount: string) => ({
    reference, version: (await read()).version, requestId: randomUUID(),
    kind, amount, method: "DuitNow QR", paidOn: malaysiaToday(), note: "Private reconciliation note",
  });
  const pay = async (kind: PaymentKind, amount: string) => recordPayment(db, await payment(kind, amount));
  return { db, reference, request, read, payment, pay };
}

test("whole and decimal RM convert to exact sen without rounding a third decimal", () => {
  assert.deepEqual(["10", "0.1", "0.29", "12.34", "1.255", "0"].map(parseSen), [1000, 10, 29, 1234, null, null]);
  assert.equal(formatSen(120001), "RM 1,200.01");
});

test("booking deposits reduce rental to the sen, while security stays separate and payments stay private", async t => {
  const { db, reference, request, read, pay } = await fixture(t);
  const tracker = () => lookupStatus(db, { reference, phone: request.phone });
  const before = await tracker();
  const initial = { total: 30000, paid: 0, balance: 30000, credit: 0, deposit: 20000,
    held: 0, depositDue: 20000, returnDue: 0, state: "Unpaid" };
  assert.deepEqual((await read()).booking.summary, initial);
  const part = { ...initial, paid: 4107, balance: 25893, state: "Part paid" };
  assert.deepEqual((await pay("advance", "41.07")).booking.summary, part);
  assert.deepEqual((await pay("security", "100.01")).booking.summary, { ...part, held: 10001, depositDue: 9999 });
  await assert.rejects(pay("advance", "258.94"), { status: 400 });
  await assert.rejects(pay("rental", "258.94"), { status: 400 });
  await assert.rejects(pay("security", "100"), { status: 400 });
  await pay("rental", "258.93");
  const full = await pay("security", "99.99");
  assert.deepEqual(full.booking.summary, { ...initial, paid: 30000, balance: 0, held: 20000, depositDue: 0, state: "Paid" });
  assert.deepEqual(full.entries.map(entry => entry.amount).sort((a, b) => a - b), [4107, 9999, 10001, 25893]);
  assert.deepEqual(await tracker(), before);
});

test("extensions and price changes recompute balances and credit against payments already received", async t => {
  const { db, reference, read, pay, payment } = await fixture(t);
  await pay("rental", "300");
  await pay("security", "120");
  const stale = await payment("security", "10");
  const { booking } = await readEdit(db, reference);
  const change = { reference, version: booking.version, vehicleId: booking.vehicleId, revision: 0,
    trip: withDuration(booking.trip, 4) };
  const extended = await saveEdit(db, change);
  await assert.rejects(recordPayment(db, stale), { status: 409 });
  const due = (await read()).booking.summary;
  assert.deepEqual([due.total, due.paid, due.balance, due.state], [40000, 30000, 10000, "Part paid"]);
  await saveEdit(db, { ...change, version: extended.booking.version, rentalOverride: 200, depositOverride: 100 }, true);
  const credit = (await read()).booking.summary;
  assert.deepEqual([credit.total, credit.balance, credit.credit, credit.state], [26000, 0, 4000, "Credit"]);
  const settled = (await pay("refund", "40")).booking.summary;
  assert.deepEqual([settled.paid, settled.credit, settled.state], [26000, 0, "Paid"]);
  assert.deepEqual([settled.deposit, settled.held, settled.returnDue], [10000, 12000, 2000]);
});

test("payment rows show gross booking deposits separately from net rental paid and security held", async t => {
  const { db, reference, request, pay } = await fixture(t);
  const other = await addManualBooking(db, { ...request, requestId: randomUUID(), vehicleId: "v1", source: "Walk-in" });
  const row = async (id: string) => (await listPayments(db, "all", id, 1)).items[0];
  assert.equal((await row(reference)).bookingDeposit, 0);
  await pay("advance", "50.25");
  await pay("advance", "20.15");
  await pay("rental", "100");
  await pay("security", "60");
  await pay("release", "15");
  await pay("refund", "110.30");
  const { bookingDeposit, summary } = await row(reference);
  assert.equal(bookingDeposit, 7040);
  assert.equal(summary.paid, 6010);
  assert.equal(summary.balance, 23990);
  assert.equal(summary.held, 4500);
  assert.equal((await row(other.reference)).bookingDeposit, 0);
});

test("payment lists separate rental credit and deposit returns from another booking’s balance", async t => {
  const { db, reference, request, read, pay } = await fixture(t);
  const other = await addManualBooking(db, { ...request, requestId: randomUUID(), vehicleId: "v1", source: "Walk-in" });
  await pay("rental", "300");
  await pay("security", "150");
  assert.deepEqual((await listPayments(db, "paid", "", 1)).items, [{ ...(await read()).booking, bookingDeposit: 0 }]);
  const { booking } = await readEdit(db, reference);
  await saveEdit(db, { reference, version: booking.version, vehicleId: booking.vehicleId, revision: 0,
    trip: booking.trip, rentalOverride: 200, depositOverride: 100 }, true);
  const refunds = await listPayments(db, "refunds", "", 1);
  // Rental credit RM 55 and excess security RM 50. The Vios still owes 3 × RM 135.
  assert.deepEqual(refunds.totals, { paid: 30000, held: 15000, balance: 40500, refunds: 10500 });
  assert.deepEqual(refunds.items, [{ ...(await read()).booking, bookingDeposit: 0 }]);
  assert.deepEqual((await listPayments(db, "held", reference.toLowerCase(), 1)).items, refunds.items);
  assert.deepEqual((await listPayments(db, "paid", "", 1)).items, []);
  assert.deepEqual((await listPayments(db, "outstanding", "", 1)).items.map(item => item.reference), [other.reference]);
});

test("returning a car makes the actual security held due for return, independent of rental refunds", async t => {
  const { db, reference, read, pay } = await fixture(t);
  await pay("rental", "300");
  await pay("security", "200");
  assert.equal(await recordHandover(db, reference, "pickup", { early: true, odometer: 100, fuel: 90 }), "updated");
  assert.equal((await pay("release", "149.50")).booking.summary.returnDue, 0);
  assert.equal(await recordHandover(db, reference, "return", { odometer: 140, fuel: 90 }), "updated");
  assert.equal((await read()).booking.summary.returnDue, 5050);
  await assert.rejects(pay("release", "50.51"), { status: 400 });
  const partial = (await pay("release", "50.49")).booking.summary;
  assert.deepEqual([partial.held, partial.returnDue, partial.paid], [1, 1, 30000]);
  const released = (await pay("release", "0.01")).booking.summary;
  assert.deepEqual([released.held, released.returnDue, released.balance], [0, 0, 0]);
});

test("cancellation retains rental credit and security until staff record each repayment", async t => {
  const { db, reference, read, pay } = await fixture(t);
  await pay("advance", "60.12");
  await pay("security", "100");
  assert.equal(await changeStatus(db, reference, "cancelled"), "updated");
  const cancelled = (await read()).booking.summary;
  assert.deepEqual([cancelled.total, cancelled.balance, cancelled.paid, cancelled.credit], [0, 0, 6012, 6012]);
  assert.deepEqual([cancelled.held, cancelled.returnDue, cancelled.depositDue, cancelled.state], [10000, 10000, 0, "Credit"]);
  for (const kind of ["advance", "rental", "security"] as const) await assert.rejects(pay(kind, "1"), { status: 400 });
  await assert.rejects(pay("refund", "60.13"), { status: 400 });
  const refunded = (await pay("refund", "60.12")).booking.summary;
  assert.deepEqual([refunded.credit, refunded.paid, refunded.returnDue], [0, 0, 10000]);
  const settled = await pay("release", "100");
  assert.equal(settled.booking.summary.returnDue, 0);
  assert.equal(settled.booking.summary.state, "Cancelled");
  assert.equal(settled.entries.length, 4);
});

test("pending and declined requests cannot receive payments", async t => {
  const { db, request, payment } = await fixture(t);
  const { reference } = await addRequest(db, { ...request, ...customerFields, vehicleId: "v1", requestId: randomUUID() });
  const body = { ...await payment("advance", "10"), reference };
  await assert.rejects(readPayments(db, reference), { status: 409 });
  await assert.rejects(recordPayment(db, body), { status: 409 });
  assert.equal(await changeStatus(db, reference, "declined"), "updated");
  await assert.rejects(readPayments(db, reference), { status: 409 });
  await assert.rejects(recordPayment(db, body), { status: 409 });
  assert.equal((await db.execute("SELECT id FROM booking_payments")).rows.length, 0);
});

test("retrying the same payment records one entry and a reused ID cannot change the amount", async t => {
  const { db, read, payment } = await fixture(t);
  const body = await payment("rental", "12.34");
  const saved = await recordPayment(db, body);
  assert.notEqual(saved.version, body.version);
  assert.deepEqual(await recordPayment(db, body), saved);
  await assert.rejects(recordPayment(db, { ...body, version: saved.version, amount: "12.35" }), { status: 409 });
  const { entries } = await read();
  assert.equal(entries.length, 1);
  const { amount, method, kind, paidOn, note } = entries[0];
  assert.deepEqual({ amount, method, kind, paidOn, note },
    { amount: 1234, method: body.method, kind: body.kind, paidOn: body.paidOn, note: body.note });
});

test("two staff posting different payments with the same version have exactly one winner", async t => {
  const { db, read, payment } = await fixture(t);
  const body = await payment("advance", "20");
  const results = await Promise.allSettled([recordPayment(db, body),
    recordPayment(db, { ...body, requestId: randomUUID(), amount: "30" })]);
  const winner = results.find(result => result.status === "fulfilled");
  assert.ok(winner);
  assert.equal(results.find(result => result.status === "rejected")?.reason.status, 409);
  const current = await read();
  assert.deepEqual(current, winner.value);
  assert.equal(current.entries.length, 1);
  assert.equal(current.booking.summary.paid, current.entries[0].amount);
});

test("invalid amounts, future Sabah dates, overpayments and unsupported entries never change the ledger", async t => {
  const { db, read, pay, payment } = await fixture(t);
  const before = await read();
  const body = await payment("rental", "1");
  for (const amount of ["", "0", "0.00", "-1", "1.001", "1e2", "NaN", "300.01", "999999999999999999", 1]) {
    await assert.rejects(recordPayment(db, { ...body, amount }), { status: 400 });
  }
  for (const change of [{ paidOn: defaultTrip().pickupDate }, { paidOn: "2025-02-29" }, { kind: "transfer" },
    { method: "Unknown" }, { requestId: "bad" }, { status: "Paid" }]) {
    await assert.rejects(recordPayment(db, { ...body, ...change }), { status: 400 });
  }
  await assert.rejects(pay("security", "200.01"), { status: 400 });
  await assert.rejects(pay("release", "0.01"), { status: 400 });
  await assert.rejects(pay("refund", "0.01"), { status: 400 });
  assert.deepEqual(await read(), before);
});
