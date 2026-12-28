import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { pathToFileURL } from "node:url";
import { createClient } from "@libsql/client";
import { defaultTrip, malaysiaToday } from "../src/lib/rental";
import { deleteSingleRecord, readSingleCleanup } from "../src/lib/server/cleanup";
import { initialize } from "../src/lib/server/database";
import { readPaymentChanges } from "../src/lib/server/payment-history";
import { deletePayment, editPayment, readPayments, recordPayment } from "../src/lib/server/payments";
import { addManualBooking } from "../src/lib/server/requests";
import { hashPassword, issueSession, revokeSession } from "../src/lib/server/security";

async function fixture(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), "gm-payment-history-"));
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
  const book = async (vehicleId: string) => (await addManualBooking(db, {
    requestId: randomUUID(), source: "Phone", name: "Private renter", phone: "0120001188",
    vehicleId, revision: 0, trip: defaultTrip(), addOnIds: [],
  })).reference;
  const reference = await book("v3");
  const today = malaysiaToday();
  const pay = async (ref = reference) => {
    const requestId = randomUUID();
    await recordPayment(db, {
      reference: ref, version: (await readPayments(db, ref)).version, requestId, kind: "advance",
      amount: "45.05", method: "Cash", paidOn: today, note: "Internal payment note",
    });
    return requestId;
  };
  const target = async (entryId: string, ref = reference) => ({
    reference: ref, entryId, version: (await readPayments(db, ref)).version,
  });
  const edit = async (id: string, amount: string, method: string, paidOn = today, reason = "Wrong amount") =>
    editPayment(db, owner, { ...await target(id), amount, method, paidOn, reason });
  const remove = async (id: string, ref = reference) => deletePayment(db, owner, { ...await target(id, ref), reason: "Duplicate entry" });
  const history = (ref = reference) => readPaymentChanges(db, owner, ref);
  return { db, owner, hash, login, reference, book, today, pay, edit, remove, history };
}

test("history preserves the payment values and actor at each edit and deletion, newest first", async t => {
  const { db, today, pay, edit, remove, history } = await fixture(t);
  const id = await pay();
  assert.deepEqual(await history(), []);
  const yesterday = malaysiaToday(new Date(Date.now() - 86_400_000));
  await edit(id, "40.15", "Bank transfer", yesterday, "  Corrected from the receipt  ");
  await db.execute("UPDATE staff_users SET name = 'Second Name', username = 'second' WHERE id = 'superadmin'");
  await edit(id, "37.80", "DuitNow QR", yesterday);
  await remove(id);
  await db.execute("UPDATE staff_users SET name = 'Current Name', username = 'current' WHERE id = 'superadmin'");

  const events = await history();
  assert.deepEqual(events.map(event => event.action), ["delete", "edit", "edit"]);
  assert.deepEqual(events.map(e => e.reason), ["Duplicate entry", "Wrong amount", "Corrected from the receipt"]);
  const initial = { amount: 4505, paidOn: today, method: "Cash" };
  const first = { amount: 4015, paidOn: yesterday, method: "Bank transfer" };
  const final = { amount: 3780, paidOn: yesterday, method: "DuitNow QR" };
  assert.deepEqual(events.map(event => event.before), [final, first, initial]);
  assert.deepEqual(events.map(event => event.after), [null, final, first]);
  assert.deepEqual(events.map(({ actor }) => [actor.name, actor.username]), [
    ["Second Name", "second"], ["Second Name", "second"], ["Super Admin", "superadmin"],
  ]);
  const timestamps = await db.execute(`SELECT edited_at AS stamp FROM booking_payment_edits
    UNION ALL SELECT voided_at FROM booking_payment_voids ORDER BY stamp DESC`);
  assert.deepEqual(events.map(event => event.changedAt), timestamps.rows.map(row => row.stamp));
  for (const event of events) {
    assert.equal(event.entryId, id);
    assert.equal(event.kind, "advance");
  }
  assert.doesNotMatch(JSON.stringify(events), /Private renter|0120001188|Internal payment note|password_hash/);
});

test("older deletion history uses only the last known method for the same payment", async t => {
  const { db, reference, pay, edit, remove, history } = await fixture(t);
  const edited = await pay();
  const untouched = await pay();
  await edit(edited, "45.05", "Card");
  await edit(edited, "45.05", "E-wallet");
  await remove(edited);
  await remove(untouched);
  // Simulate the older schema, which recorded payment IDs and amounts but no method on deletion.
  await db.execute({ sql: "DELETE FROM booking_payment_change_details WHERE reference = ?", args: [reference] });
  await initialize(db);
  const changes = await history();
  assert.equal(changes.length, 4);
  assert.ok(changes.every(change => change.reason === null));
  assert.ok(changes.every(change => change.actor.name === "Super Admin" && change.actor.username === null));
  const deleted = changes.filter(event => event.action === "delete");
  assert.equal(deleted.find(event => event.entryId === edited)?.before.method, "E-wallet");
  assert.equal(deleted.find(event => event.entryId === untouched)?.before.method, null);
});

test("a booking's private correction history is isolated and removed with that booking", async t => {
  const { db, owner, reference, book, pay, edit, remove, history } = await fixture(t);
  const other = await book("v1");
  const id = await pay();
  await edit(id, "50", "Card");
  await remove(id);
  assert.deepEqual(await history(other), []);
  const otherId = await pay(other);
  await remove(otherId, other);
  const unaffected = await history(other);
  assert.deepEqual(unaffected.map(event => event.entryId), [otherId]);
  assert.equal(unaffected[0].before.method, "Cash");
  assert.deepEqual((await history()).map(event => event.entryId), [id, id]);
  const key = "booking:" + reference;
  const review = await readSingleCleanup(db, owner, key);
  assert.ok(review);
  assert.equal(await deleteSingleRecord(db, owner, { key, confirmation: "DELETE", version: review.version }), "deleted");
  await assert.rejects(history(), { status: 404 });
  for (const table of ["booking_payment_change_reasons", "booking_payment_change_details", "booking_payment_edits", "booking_payment_voids"]) {
    const rows = await db.execute({ sql: "SELECT 1 FROM " + table + " WHERE reference = ?", args: [reference] });
    assert.equal(rows.rows.length, 0, table);
  }
  assert.deepEqual(await history(other), unaffected);
});

test("only the current Super Admin can read changes for a valid existing booking", async t => {
  const { db, owner, reference, hash, login, pay, remove, history } = await fixture(t);
  await remove(await pay());
  await assert.rejects(history("bad-reference"), { status: 400 });
  await assert.rejects(history("GM-000000000000"), { status: 404 });
  await assert.rejects(readPaymentChanges(db, "", reference), { status: 401 });
  for (const role of ["admin", "staff"]) {
    await db.execute({
      sql: "INSERT INTO staff_users(id, username, name, role, password_hash) VALUES (?, ?, 'Test account', ?, ?)",
      args: [randomUUID(), role, role, hash],
    });
    await assert.rejects(readPaymentChanges(db, await login(role), reference), { status: 403 });
  }
  await revokeSession(db, owner);
  await assert.rejects(history(), { status: 401 });
});

test("editing and deleting require a meaningful reason which must save in the same transaction", async t => {
  const { db, owner, reference, pay, history, edit, remove, today } = await fixture(t);
  const entryId = await pay();
  const before = await readPayments(db, reference);
  const correction = { reference, entryId, version: before.version };
  for (const reason of [undefined, null, 123, "", "   ", "\u200b", ".", "a\nb", "a".repeat(251)]) {
    await assert.rejects(deletePayment(db, owner, { ...correction, reason }), { status: 400 });
    await assert.rejects(editPayment(db, owner, {
      ...correction, reason, amount: "28.50", paidOn: today, method: "Cash",
    }), { status: 400 });
  }
  assert.deepEqual(await readPayments(db, reference), before);
  assert.deepEqual(await history(), []);

  await db.execute(`CREATE TRIGGER suppress_reason BEFORE INSERT ON booking_payment_change_reasons
    BEGIN SELECT RAISE(IGNORE); END`);
  await assert.rejects(edit(entryId, "52", "Cash"));
  await assert.rejects(remove(entryId));
  assert.deepEqual(await readPayments(db, reference), before);
  assert.deepEqual(await history(), []);
  await db.execute("DROP TRIGGER suppress_reason");

  await edit(entryId, "52", "Cash", today, "Amaun tersalah catat");
  await remove(entryId);
  assert.deepEqual((await history()).map(event => event.reason), ["Duplicate entry", "Amaun tersalah catat"]);
});
