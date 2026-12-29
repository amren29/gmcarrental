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
import { deletePayment, listPayments, readPayments, recordPayment } from "../src/lib/server/payments";
import { documentData } from "../src/lib/server/pdf/data";
import { addManualBooking, listRequests, trackRequest } from "../src/lib/server/requests";
import { hashPassword, issueSession, revokeSession } from "../src/lib/server/security";

async function fixture(t: TestContext) {
  // libSQL transactions use a separate connection, so they need the same temporary file.
  const dir = await mkdtemp(join(tmpdir(), "gm-correction-"));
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
  const pay = async (kind: PaymentKind, amount: string) => {
    const requestId = randomUUID();
    await recordPayment(db, {
      reference, version: (await read()).version, requestId, kind, amount, method: "Cash", paidOn: malaysiaToday(),
    });
    return requestId;
  };
  const remove = async (entryId: string) => deletePayment(db, owner, {
    reference, entryId, version: (await read()).version, reason: "Duplicate entry",
  });
  return { db, hash, login, owner, reference, phone, book, read, pay, remove };
}

test("correcting a deposit reopens the balance everywhere and keeps the rental confirmed", async t => {
  const { db, reference, phone, read, pay, remove } = await fixture(t);
  const total = (await read()).booking.summary.total;
  const advance = await pay("advance", "45.05");
  const rent = await pay("rental", ((total - 4505) / 100).toFixed(2));
  const paid = await read();
  assert.equal(paid.booking.summary.state, "Paid");
  const corrected = await remove(advance);
  assert.deepEqual(await read(), corrected);
  assert.deepEqual(corrected.entries.map(entry => entry.id), [rent]);
  assert.equal(corrected.booking.status, "confirmed");
  const { summary } = corrected.booking;
  assert.deepEqual([summary.paid, summary.balance, summary.state], [total - 4505, 4505, "Part paid"]);
  const list = await listPayments(db, "outstanding", reference, 1);
  assert.deepEqual([list.items[0].bookingDeposit, list.totals.paid, list.totals.balance], [0, total - 4505, 4505]);
  assert.deepEqual((await listRequests("confirmed", 1, db, reference)).items[0].payment, summary);
  const overview = await getOverview(new Date(), db);
  assert.equal(overview.collections.reduce((sum, day) => sum + day.amount, 0), summary.paid);
  await assert.rejects(documentData(db, reference, "invoice", paid.version), { status: 409 });
  const receipt = { reference, phone, type: "receipt" };
  assert.deepEqual((await customerDocument(db, receipt)).entries.map(e => e.amount), [summary.paid]);
  const empty = await remove(rent);
  assert.deepEqual([empty.entries.length, empty.booking.summary.balance, empty.booking.summary.state], [0, total, "Unpaid"]);
  const tracked = await trackRequest(db, { reference, phone });
  assert.ok(tracked.status === "confirmed" && "receiptAvailable" in tracked && !tracked.receiptAvailable);
  await assert.rejects(customerDocument(db, receipt), { status: 409 });
  assert.equal((await customerDocument(db, { reference, phone, type: "invoice" })).booking.summary.balance, total);
});

test("refunds and deposit returns must be covered by the remaining entries in their own category", async t => {
  const { read, pay, remove } = await fixture(t);
  const rental = await pay("rental", "60");
  const security = await pay("security", "80");
  const refund = await pay("refund", "10.50");
  const release = await pay("release", "50");
  const before = await read();
  for (const id of [rental, security]) await assert.rejects(remove(id), { status: 409 });
  assert.deepEqual(await read(), before);
  const restored = (await remove(release)).booking.summary;
  assert.deepEqual([restored.held, restored.paid, restored.balance], [8000, 4950, before.booking.summary.balance]);
  const freed = (await remove(security)).booking.summary;
  assert.deepEqual([freed.held, freed.depositDue, freed.balance], [0, freed.deposit, restored.balance]);
  const corrected = (await remove(refund)).booking.summary;
  assert.deepEqual([corrected.paid, corrected.balance, corrected.held], [6000, corrected.total - 6000, 0]);
});

test("a replacement at the same entry count cannot revive old writes, receipts or booking deletion reviews", async t => {
  const { db, reference, owner, pay, read, remove } = await fixture(t);
  const id = await pay("rental", "20");
  const key = "booking:" + reference;
  const preview = () => readSingleCleanup(db, owner, key);
  const oldReview = await preview();
  const old = await read();
  const oldNumber = (await documentData(db, reference, "receipt")).number;
  const empty = await remove(id);
  const body = { reference, requestId: id, kind: "rental", amount: "20", method: "Cash", paidOn: malaysiaToday() };
  await assert.rejects(recordPayment(db, { ...body, version: empty.version }), { status: 409 });
  const replacement = await pay("rental", "20");
  assert.notEqual((await documentData(db, reference, "receipt")).number, oldNumber);
  await assert.rejects(recordPayment(db, { ...body, requestId: randomUUID(), version: old.version }), { status: 409 });
  await assert.rejects(deletePayment(db, owner, { reference, entryId: replacement, version: old.version, reason: "Duplicate entry" }), { status: 409 });
  const cleanup = (version?: string) => deleteSingleRecord(db, owner, { key, confirmation: "DELETE", version });
  assert.equal(await cleanup(oldReview?.version), "stale");
  assert.deepEqual((await read()).entries.map(e => e.id), [replacement]);
  assert.equal(await cleanup((await preview())?.version), "deleted");
  assert.equal((await db.execute("SELECT COUNT(*) AS n FROM booking_payment_voids")).rows[0].n, 0);
});

test("a correction needs a current owner session, matching entry and no in-flight WhatsApp send", async t => {
  const { db, owner, login, hash, reference, book, read, pay } = await fixture(t);
  const entryId = await pay("advance", "20");
  const before = await read();
  const body = { reference, entryId, version: before.version, reason: "Wrong booking" };
  for (const role of ["admin", "staff"]) {
    await db.execute({
      sql: "INSERT INTO staff_users(id, username, name, role, password_hash) VALUES (?, ?, 'Test account', ?, ?)",
      args: [randomUUID(), role, role, hash],
    });
    await assert.rejects(deletePayment(db, await login(role), body), { status: 403 });
  }
  await assert.rejects(deletePayment(db, owner, { ...body, entryId: "" }), { status: 400 });
  const other = await book("v1");
  const version = (await readPayments(db, other)).version;
  await assert.rejects(deletePayment(db, owner, { reference: other, entryId, version, reason: "Wrong booking" }), { status: 409 });
  await db.execute({
    sql: "INSERT INTO whatsapp_sends(id, reference, fingerprint, state, created_at) VALUES (?, ?, 'test', 'sending', ?)",
    args: [randomUUID(), reference, Date.now()],
  });
  await assert.rejects(deletePayment(db, owner, body), { status: 409 });
  await revokeSession(db, owner);
  await assert.rejects(deletePayment(db, owner, body), { status: 403 });
  assert.deepEqual(await read(), before);
});
