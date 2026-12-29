import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { pathToFileURL } from "node:url";
import { createClient } from "@libsql/client";
import { paymentLimit, type PaymentKind } from "../src/lib/payments";
import { defaultTrip, malaysiaToday } from "../src/lib/rental";
import { readEdit, saveEdit } from "../src/lib/server/booking-edit";
import { initialize } from "../src/lib/server/database";
import { editPayment, readPayments, recordPayment } from "../src/lib/server/payments";
import { addManualBooking } from "../src/lib/server/requests";
import { hashPassword, issueSession } from "../src/lib/server/security";

async function fixture(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), "gm-refund-"));
  const db = createClient({ url: pathToFileURL(join(dir, "refund.db")).href });
  t.after(async () => { db.close(); await rm(dir, { recursive: true, force: true }); });
  const password = randomBytes(24).toString("hex");
  await initialize(db, await hashPassword(password));
  const { reference } = await addManualBooking(db, {
    requestId: randomUUID(), source: "Phone", name: "Test rental", phone: "0120002222",
    vehicleId: "v3", trip: defaultTrip(new Date(Date.now() + 86_400_000)), revision: 0, addOnIds: [],
  });
  const read = () => readPayments(db, reference);
  const pay = async (kind: PaymentKind, amount: string) => recordPayment(db, {
    reference, version: (await read()).version, requestId: randomUUID(),
    kind, amount, method: "Cash", paidOn: malaysiaToday(),
  });
  const pickupIn = (hours: number) => db.execute({
    sql: "UPDATE rental_requests SET starts = strftime('%Y-%m-%dT%H:%M', 'now', '+8 hours', ?) WHERE reference = ?",
    args: [hours + " hours", reference],
  });
  const owner = async () => {
    const token = await issueSession(db, "superadmin", password);
    assert.ok(token);
    return token;
  };
  return { db, owner, reference, read, pay, pickupIn };
}

test("the 24-hour cutoff protects prepaid rent and booking deposits but allows security returns", async t => {
  const { pay, pickupIn, read } = await fixture(t);
  await pay("advance", "50");
  await pay("security", "200");
  await pickupIn(25);
  await pay("refund", "10");
  await pickupIn(24);
  assert.equal(paymentLimit((await read()).booking, "refund"), 0);
  await assert.rejects(pay("refund", "0.01"), /24 hours/);
  await pay("rental", "60");
  await pickupIn(-1);
  await assert.rejects(pay("refund", "1"), /24 hours/);
  const { booking } = await pay("release", "200");
  assert.equal(booking.summary.held, 0);
  assert.equal(booking.summary.paid, 10000);
});

test("only real overpayments can be refunded or added to a previous refund inside the cutoff", async t => {
  const { db, owner, reference, pay, pickupIn, read } = await fixture(t);
  const token = await owner();
  await pay("rental", "255");
  const { booking } = await readEdit(db, reference);
  await saveEdit(db, {
    reference, version: booking.version, vehicleId: booking.vehicleId, revision: 0,
    trip: booking.trip, rentalOverride: 210,
  }, true);
  await pickupIn(12);
  assert.equal(paymentLimit((await read()).booking, "refund"), 4500);
  await assert.rejects(pay("refund", "45.01"), /24 hours/);
  const posted = await pay("refund", "30");
  const refund = posted.entries.find(entry => entry.kind === "refund");
  assert.ok(refund);
  const edit = async (amount: string, method = "Cash") => editPayment(db, token, {
    reference, entryId: refund.id, amount, version: (await read()).version, method,
    reason: "Checked against transfer receipt", paidOn: malaysiaToday(),
  });
  await assert.rejects(edit("45.01"), /24 hours/);
  assert.deepEqual(await read(), posted);
  assert.equal((await edit("45")).booking.summary.credit, 0);
  await assert.rejects(edit("45.01"), /24 hours/);
  await edit("45", "Card");
  assert.equal((await edit("40")).booking.summary.credit, 500);
  assert.equal((await pay("refund", "5")).booking.summary.paid, 21000);
});

test("older writers cannot bypass the cutoff, and handover ends the restriction", async t => {
  const { db, reference, pay, pickupIn, read } = await fixture(t);
  await initialize(db);
  await pay("rental", "255");
  await pay("security", "200");
  await pay("refund", "5");
  await pay("rental", "5");
  await pickupIn(24);
  const prior = await read();
  const legacyRefund = () => db.execute({
    sql: `INSERT INTO booking_payments (id, reference, kind, amount_sen, method, paid_on, note, created_at)
      VALUES (?, ?, 'refund', 1, 'Cash', ?, '', ?)`,
    args: [randomUUID(), reference, malaysiaToday(), new Date().toISOString()],
  });
  assert.equal((await legacyRefund()).rowsAffected, 0);
  const increased = await db.execute({
    sql: "UPDATE booking_payments SET amount_sen = 501 WHERE reference = ? AND kind = 'refund'", args: [reference],
  });
  assert.equal(increased.rowsAffected, 0);
  assert.deepEqual(await read(), prior);
  await db.execute({
    sql: "INSERT INTO rental_handovers(reference,out_at,out_km,out_fuel,out_notes) VALUES(?,datetime('now'),1,100,'')",
    args: [reference],
  });
  assert.equal((await pay("refund", "1")).booking.status, "active");
});
