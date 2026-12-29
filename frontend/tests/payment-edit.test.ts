import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { pathToFileURL } from "node:url";
import { createClient } from "@libsql/client";
import type { PaymentKind } from "../src/lib/payments";
import { defaultTrip, malaysiaToday } from "../src/lib/rental";
import { deleteSingleRecord, readSingleCleanup } from "../src/lib/server/cleanup";
import { customerDocument } from "../src/lib/server/customer-document";
import { initialize } from "../src/lib/server/database";
import { getOverview } from "../src/lib/server/overview";
import { deletePayment, editPayment, listPayments, readPayments, recordPayment } from "../src/lib/server/payments";
import { documentData } from "../src/lib/server/pdf/data";
import { addManualBooking, changeStatus } from "../src/lib/server/requests";
import { hashPassword, issueSession, revokeSession } from "../src/lib/server/security";

async function fixture(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), "gm-payment-edit-"));
  const db = createClient({ url: pathToFileURL(join(dir, "payments.db")).href });
  t.after(async () => {
    db.close();
    await rm(dir, { recursive: true, force: true });
  });
  const password = randomBytes(24).toString("hex");
  const hash = await hashPassword(password);
  await initialize(db, hash);
  const login = async (username: string) => {
    const token = await issueSession(db, username, password);
    assert.ok(token);
    return token;
  };
  const owner = await login("superadmin");
  const phone = "0120000042";
  const book = async (vehicleId: string) => (await addManualBooking(db, {
    requestId: randomUUID(), name: "Test renter", source: "Phone", phone,
    vehicleId, trip: defaultTrip(new Date(Date.now() + 86_400_000)), revision: 0, addOnIds: [],
  })).reference;
  const reference = await book("v3");
  const read = () => readPayments(db, reference);
  const today = malaysiaToday();
  const pay = async (kind: PaymentKind, amount: string) => {
    const requestId = randomUUID();
    await recordPayment(db, {
      reference, version: (await read()).version, requestId, kind,
      amount, method: "Cash", paidOn: today, note: "Private test note",
    });
    return requestId;
  };
  const body = async (entryId: string, amount: string) => ({
    reference, entryId, version: (await read()).version, reason: "Corrected from bank slip", amount, method: "Cash", paidOn: today,
  });
  const edit = async (entryId: string, amount: string) => editPayment(db, owner, await body(entryId, amount));
  return { db, hash, login, owner, reference, phone, book, read, today, pay, body, edit };
}

test("editing a deposit in place updates balance, collection date and the customer receipt", async t => {
  const { db, reference, owner, phone, today, pay, read, body } = await fixture(t);
  const id = await pay("advance", "45.05");
  const rental = await pay("rental", "50");
  const before = await read();
  const oldReceipt = await documentData(db, reference, "receipt");
  const paidOn = malaysiaToday(new Date(Date.now() - 2 * 86_400_000));
  const update = { ...await body(id, "31.27"), paidOn, method: "DuitNow QR" };
  const after = await editPayment(db, owner, update);
  assert.deepEqual(after, await read());
  assert.equal(after.revision, before.revision + 1);
  assert.notEqual(after.version, before.version);
  assert.deepEqual(after.entries, [
    before.entries.find(e => e.id === rental),
    { ...before.entries.find(e => e.id === id), amount: 3127, paidOn, method: update.method },
  ]);
  const { summary } = after.booking;
  assert.deepEqual([summary.paid, summary.balance, summary.held], [8127, summary.total - 8127, 0]);
  const list = await listPayments(db, "outstanding", reference, 1);
  assert.deepEqual([list.items[0].bookingDeposit, list.totals.paid, list.totals.balance], [3127, 8127, summary.balance]);
  const { collections } = await getOverview(new Date(), db);
  assert.equal(collections.find(day => day.date === paidOn)?.amount, 3127);
  assert.equal(collections.find(day => day.date === today)?.amount, 5000);
  await assert.rejects(documentData(db, reference, "receipt", before.version), { status: 409 });
  const receipt = await customerDocument(db, { reference, phone, type: "receipt" });
  assert.notEqual(receipt.number, oldReceipt.number);
  assert.doesNotMatch(JSON.stringify([receipt, after]), /Corrected from bank slip/);
  assert.deepEqual(receipt.entries[0], { kind: "advance", paidOn, method: update.method, amount: 3127 });
  assert.deepEqual(receipt.booking.summary, summary);
});

test("a method-only edit invalidates earlier reviews and keeps a private history through entry deletion", async t => {
  const { db, owner, reference, pay, body, read } = await fixture(t);
  const entryId = await pay("rental", "20");
  const key = "booking:" + reference;
  const review = () => readSingleCleanup(db, owner, key);
  const cleanup = (version?: string) => deleteSingleRecord(db, owner, { key, confirmation: "DELETE", version });
  const original = await review();
  const before = await read();
  const change = { ...await body(entryId, "20.00"), method: "Card" };
  const after = await editPayment(db, owner, change);
  assert.deepEqual(after.booking, before.booking);
  assert.equal(after.revision, before.revision + 1);
  assert.equal(after.entries[0].method, "Card");
  await assert.rejects(editPayment(db, owner, { ...change, amount: "22" }), { status: 409 });
  await assert.rejects(deletePayment(db, owner, { reference, entryId, version: before.version, reason: "Wrong booking" }), { status: 409 });
  assert.equal(await cleanup(original?.version), "stale");
  const latest = await deletePayment(db, owner, { reference, entryId, version: after.version, reason: "Wrong booking" });
  assert.equal(latest.revision, after.revision + 1);
  assert.equal(latest.entries.length, 0);
  const edits = async () => (await db.execute({
    sql: "SELECT * FROM booking_payment_edits WHERE reference = ? AND entry_id = ?", args: [reference, entryId],
  })).rows;
  const rows = await edits();
  assert.equal(rows.length, 1);
  const audit = rows[0];
  assert.deepEqual([audit.old_method, audit.new_method, audit.edited_by], ["Cash", "Card", "superadmin"]);
  assert.ok(!Object.values(audit).includes("Private test note"));
  assert.equal(await cleanup((await review())?.version), "deleted");
  assert.equal((await edits()).length, 0);
});

test("incoming payments, refunds and security returns can only change within their own limits", async t => {
  const { pay, read, edit } = await fixture(t);
  const rental = await pay("rental", "60");
  const security = await pay("security", "80");
  const refund = await pay("refund", "10.50");
  const release = await pay("release", "50");
  const before = await read();
  const { balance, depositDue } = before.booking.summary;
  for (const [id, amount] of [
    [rental, "10.49"], [security, "49.99"], [refund, "60.01"], [release, "80.01"],
    [rental, ((6001 + balance) / 100).toFixed(2)], [security, ((8001 + depositDue) / 100).toFixed(2)],
  ]) await assert.rejects(edit(id, amount), { status: 400 });
  assert.deepEqual(await read(), before);
  const returned = (await edit(release, "80")).booking.summary;
  assert.deepEqual([returned.held, returned.paid], [0, 4950]);
  const held = (await edit(security, "90")).booking.summary;
  assert.deepEqual([held.held, held.balance], [1000, balance]);
  const refunded = (await edit(refund, "60")).booking.summary;
  assert.deepEqual([refunded.paid, refunded.balance, refunded.held], [0, refunded.total, 1000]);
  const paid = (await edit(rental, ((6000 + refunded.total) / 100).toFixed(2))).booking.summary;
  assert.deepEqual([paid.balance, paid.state, paid.held], [0, "Paid", 1000]);
});

test("existing rental credit allows date corrections and reductions without increasing the credit", async t => {
  const { db, owner, reference, pay, body, edit } = await fixture(t);
  const id = await pay("advance", "30");
  assert.equal(await changeStatus(db, reference, "cancelled"), "updated");
  const paidOn = malaysiaToday(new Date(Date.now() - 86_400_000));
  const corrected = await editPayment(db, owner, { ...await body(id, "30"), paidOn });
  assert.equal(corrected.entries[0].paidOn, paidOn);
  assert.equal(corrected.booking.summary.credit, 3000);
  await assert.rejects(edit(id, "30.01"), { status: 400 });
  assert.equal((await edit(id, "15")).booking.summary.credit, 1500);
});

test("invalid changes, unauthorized sessions, mismatched bookings and in-flight sends leave no edits", async t => {
  const { db, owner, login, hash, reference, book, pay, read, body } = await fixture(t);
  const id = await pay("advance", "20");
  const before = await read();
  const change = await body(id, "25");
  for (const invalid of [
    { amount: "0" }, { amount: "20.00" }, { amount: "12.345" }, { amount: "-5" }, { amount: 10 },
    { paidOn: "2025-02-29" }, { paidOn: malaysiaToday(new Date(Date.now() + 86_400_000)) },
    { method: "Unknown" }, { kind: "refund" }, { note: "overwrite" }, { entryId: "" },
  ]) await assert.rejects(editPayment(db, owner, { ...change, ...invalid }), { status: 400 });
  for (const role of ["admin", "staff"]) {
    await db.execute({
      sql: "INSERT INTO staff_users(id, username, name, role, password_hash) VALUES (?, ?, 'Test account', ?, ?)",
      args: [randomUUID(), role, role, hash],
    });
    await assert.rejects(editPayment(db, await login(role), change), { status: 403 });
  }
  const other = await book("v1");
  const { version } = await readPayments(db, other);
  await assert.rejects(editPayment(db, owner, { ...change, reference: other, version }), { status: 409 });
  await db.execute({
    sql: "INSERT INTO whatsapp_sends(id, reference, fingerprint, state, created_at) VALUES (?, ?, 'test', 'sending', ?)",
    args: [randomUUID(), reference, Date.now()],
  });
  await assert.rejects(editPayment(db, owner, change), { status: 409 });
  await revokeSession(db, owner);
  await assert.rejects(editPayment(db, owner, change), { status: 403 });
  assert.deepEqual(await read(), before);
  assert.equal((await db.execute("SELECT COUNT(*) AS n FROM booking_payment_edits")).rows[0].n, 0);
});

test("failed payment updates roll back the edit history and the original payment together", async t => {
  const { db, pay, read, edit } = await fixture(t);
  const entryId = await pay("rental", "48");
  const before = await read();
  await db.execute(`CREATE TRIGGER fail_payment_edit AFTER UPDATE ON booking_payments
    BEGIN SELECT RAISE(ABORT, 'simulated payment write failure'); END`);
  await assert.rejects(edit(entryId, "42"));
  assert.deepEqual(await read(), before);
  assert.equal((await db.execute("SELECT COUNT(*) AS n FROM booking_payment_edits")).rows[0].n, 0);
  await db.execute("DROP TRIGGER fail_payment_edit");
  assert.equal((await edit(entryId, "42")).revision, before.revision + 1);
});
