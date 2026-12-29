import { settleForPickup } from "./pickup-payments";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { pathToFileURL } from "node:url";
import { createClient } from "@libsql/client";
import { defaultTrip, malaysiaToday } from "../src/lib/rental";
import { deleteRecords, deleteSingleRecord, readCleanup, readSingleCleanup } from "../src/lib/server/cleanup";
import { initialize } from "../src/lib/server/database";
import { readPayments, recordPayment } from "../src/lib/server/payments";
import { addManualBooking, recordHandover } from "../src/lib/server/requests";
import { hashPassword, issueSession, revokeSession, sessionUser } from "../src/lib/server/security";

async function fixture(t: TestContext) {
  // A file keeps the same database across libSQL's separate transaction connections.
  const directory = await mkdtemp(join(tmpdir(), "gm-cleanup-"));
  const db = createClient({ url: pathToFileURL(join(directory, "test.db")).href });
  t.after(async () => {
    db.close();
    await rm(directory, { recursive: true, force: true });
  });
  const password = randomBytes(24).toString("hex");
  const hash = await hashPassword(password);
  await initialize(db, hash);
  const staff = randomUUID();
  await db.execute({
    sql: `INSERT INTO staff_users(id, username, name, role, password_hash)
          VALUES (?, 'desk', 'Test Desk', 'staff', ?), (?, 'manager', 'Test Manager', 'admin', ?)`,
    args: [staff, hash, randomUUID(), hash],
  });
  const login = async (username: string) => {
    const token = await issueSession(db, username, password);
    assert.ok(token);
    return token;
  };
  const owner = await login("superadmin");
  const book = async (vehicleId: string) => (await addManualBooking(db, {
    requestId: randomUUID(), vehicleId, revision: 0, trip: defaultTrip(),
    source: "Phone", name: "Test Renter", phone: "0120000000", addOnIds: [],
  })).reference;
  const reference = await book("v1");
  const pay = async (ref = reference) => recordPayment(db, {
    reference: ref, version: (await readPayments(db, ref)).version, requestId: randomUUID(),
    kind: "advance", amount: "20", method: "DuitNow QR", paidOn: malaysiaToday(),
  });
  const preview = async () => {
    const snapshot = await readCleanup(db, owner);
    assert.ok(snapshot);
    return snapshot;
  };
  const request = async (...keys: string[]) => ({ keys, version: (await preview()).version, confirmation: "DELETE" });
  const single = async (key: string) => {
    const snapshot = await readSingleCleanup(db, owner, key);
    assert.ok(snapshot);
    assert.deepEqual(snapshot.items.map(item => item.key), [key]);
    return { key, version: snapshot.version, confirmation: "DELETE" };
  };
  return { db, owner, staff, login, book, reference, booking: "booking:" + reference, pay, preview, request, single };
}

test("only a current Super Admin session can review or delete and the owner is never a target", async t => {
  const { db, owner, login, preview, booking, request } = await fixture(t);
  const input = await request(booking);
  assert.ok(!(await preview()).items.some(item => item.key === "user:superadmin"));
  for (const token of ["", await login("desk"), await login("manager")]) {
    assert.equal(await readCleanup(db, token), null);
    assert.equal(await deleteRecords(db, token, input), "denied");
  }
  for (const keys of [[], [booking, "user:superadmin"], [booking, booking], [booking, "car:missing"]]) {
    assert.equal(await deleteRecords(db, owner, { ...input, keys }), "invalid");
  }
  assert.equal(await deleteRecords(db, owner, { ...input, confirmation: "delete" }), "invalid");
  assert.equal((await sessionUser(db, owner))?.id, "superadmin");
  await revokeSession(db, owner);
  assert.equal(await deleteRecords(db, owner, input), "denied");
  assert.equal((await db.execute("SELECT * FROM rental_requests")).rows.length, 1);
});

test("a payment after review or a WhatsApp send in progress prevents deletion", async t => {
  const { db, owner, booking, reference, pay, request } = await fixture(t);
  const before = await request(booking);
  await pay();
  assert.equal(await deleteRecords(db, owner, before), "stale");
  await db.execute({
    sql: "INSERT INTO whatsapp_sends(id,reference,fingerprint,state,created_at) VALUES (?,?,'test','sending',?)",
    args: [randomUUID(), reference, Date.now()],
  });
  assert.equal(await deleteRecords(db, owner, await request(booking)), "sending");
  assert.equal((await readPayments(db, reference)).entries.length, 1);
});

test("cars require all linked bookings and blocks, and selected records leave no dependent rows", async t => {
  const { db, owner, login, staff, booking, book, reference, pay, request, preview } = await fixture(t);
  const desk = await login("desk");
  const other = await book("v3");
  await pay(other);
  await settleForPickup(db, reference);
  assert.equal(await recordHandover(db, reference, "pickup", { early: true, odometer: 200, fuel: 50 }), "updated");
  const block = randomUUID();
  await db.batch([
    { sql: "INSERT INTO whatsapp_sends(id,reference,fingerprint,state,created_at) VALUES (?,?,'test','accepted',?)",
      args: [randomUUID(), reference, Date.now()] },
    { sql: "INSERT INTO vehicle_blocks VALUES (?,'v1','2020-01-01T10:00','2020-01-02T10:00','Test','2020-01-01')",
      args: [block] },
    "INSERT INTO fleet_photos VALUES ('sample','v1',X'0102')",
    "UPDATE payment_settings SET revision=1, bank='Example Bank', holder='Example', account='0000000000', qr=X'0304'",
  ], "write");
  const selected = ["car:v1", booking, "block:" + block, "user:" + staff];
  const visible = (await preview()).items.map(item => item.key);
  for (const key of selected) assert.ok(visible.includes(key), key);
  for (const linked of [booking, "block:" + block]) {
    assert.equal(await deleteRecords(db, owner, await request("car:v1", linked)), "linked");
  }
  assert.equal(await deleteRecords(db, owner, await request(...selected)), "deleted");
  await initialize(db);
  assert.equal(await sessionUser(db, desk), null);
  assert.equal((await sessionUser(db, owner))?.id, "superadmin");
  assert.deepEqual((await db.execute("SELECT username FROM staff_users ORDER BY username")).rows.map(r => r.username),
    ["manager", "superadmin"]);
  for (const table of ["vehicle_blocks", "fleet_photos", "rental_handovers", "whatsapp_sends"]) {
    assert.equal((await db.execute("SELECT * FROM " + table)).rows.length, 0, table);
  }
  for (const table of ["rental_requests", "booking_payments"]) {
    assert.deepEqual((await db.execute("SELECT reference FROM " + table)).rows.map(r => r.reference), [other]);
  }
  const cars = (await db.execute("SELECT id FROM fleet_cars")).rows.map(r => r.id);
  assert.ok(!cars.includes("v1") && cars.includes("v3"));
  const [settings] = (await db.execute("SELECT bank, hex(qr) AS qr FROM payment_settings")).rows;
  assert.deepEqual([settings.bank, settings.qr], ["Example Bank", "0304"]);
  assert.equal((await db.execute("PRAGMA foreign_key_check")).rows.length, 0);
});

test("a failed parent deletion rolls back removal of linked payments", async t => {
  const { db, owner, booking, reference, pay, request } = await fixture(t);
  await pay();
  await db.execute(`CREATE TRIGGER simulate_failure BEFORE DELETE ON rental_requests
                    BEGIN SELECT RAISE(ABORT, 'test failure'); END`);
  await assert.rejects(deleteRecords(db, owner, await request(booking)), /test failure/);
  assert.equal((await readPayments(db, reference)).entries.length, 1);
});

test("clearing the entire reviewed sample leaves an empty dashboard with a working owner login", async t => {
  const { db, owner, preview, login, pay } = await fixture(t);
  await pay();
  const { items, version } = await preview();
  const input = { keys: items.map(item => item.key), version, confirmation: "DELETE" };
  assert.equal(await deleteRecords(db, owner, input), "deleted");
  await initialize(db);
  assert.deepEqual((await preview()).items, []);
  assert.equal((await sessionUser(db, await login("superadmin")))?.id, "superadmin");
  assert.notEqual(await deleteRecords(db, owner, input), "deleted");
});

test("a deletion from a list is limited to the reviewed record and the current Super Admin session", async t => {
  const { db, owner, booking, book, login, request, single } = await fixture(t);
  const other = "booking:" + await book("v2");
  const input = await single(booking);
  const bulk = await request(booking);
  for (const token of ["", await login("desk"), await login("manager")]) {
    assert.equal(await readSingleCleanup(db, token, booking), null);
    assert.equal(await deleteSingleRecord(db, token, input), "denied");
  }
  for (const key of [undefined, "", "user:superadmin", "car:missing", "car:v1:other", "payment:1", "__proto__:id"]) {
    assert.deepEqual((await readSingleCleanup(db, owner, key))?.items, []);
    assert.notEqual(await deleteSingleRecord(db, owner, { ...input, key }), "deleted");
  }
  assert.equal(await deleteSingleRecord(db, owner, { ...input, confirmation: "delete" }), "invalid");
  assert.equal(await deleteSingleRecord(db, owner, { ...input, keys: [other] }), "invalid");
  assert.equal(await deleteSingleRecord(db, owner, { ...input, key: other }), "stale");
  assert.equal(await deleteSingleRecord(db, owner, { ...input, version: bulk.version }), "stale");
  assert.equal(await deleteRecords(db, owner, { ...bulk, version: input.version }), "stale");
  assert.equal(await deleteSingleRecord(db, await login("superadmin"), input), "stale");
  await revokeSession(db, owner);
  assert.equal(await deleteSingleRecord(db, owner, input), "denied");
  assert.equal((await db.execute("SELECT reference FROM rental_requests")).rows.length, 2);
});

test("a single booking review follows its own payments, handovers and messages independently of other records", async t => {
  const { db, owner, booking, book, single, reference, pay } = await fixture(t);
  const before = await single(booking);
  await settleForPickup(db, reference);
  assert.equal(await deleteSingleRecord(db, owner, before), "stale");
  const paid = await single(booking);
  assert.equal(await recordHandover(db, reference, "pickup", { early: true, odometer: 100, fuel: 90 }), "updated");
  assert.equal(await deleteSingleRecord(db, owner, paid), "stale");
  await db.execute({
    sql: "INSERT INTO whatsapp_sends(id,reference,fingerprint,state,created_at) VALUES (?,?,'test','sending',?)",
    args: [randomUUID(), reference, Date.now()],
  });
  assert.equal(await deleteSingleRecord(db, owner, await single(booking)), "sending");
  await db.execute("UPDATE whatsapp_sends SET state='accepted'");
  const input = await single(booking);
  const target = (await readSingleCleanup(db, owner, booking))!.items[0];
  assert.deepEqual([target.payments, target.messages, target.handover], [2, 1, true]);
  const other = await book("v3");
  await pay(other);
  assert.equal(await deleteSingleRecord(db, owner, input), "deleted");
  assert.equal(await deleteSingleRecord(db, owner, input), "stale");
  for (const table of ["rental_requests", "rental_handovers", "booking_payments", "whatsapp_sends"]) {
    assert.equal((await db.execute({ sql: "SELECT reference FROM " + table + " WHERE reference=?", args: [reference] })).rows.length, 0);
  }
  assert.equal((await readPayments(db, other)).entries.length, 1);
});

test("list actions protect linked cars, release individual blocks and revoke only the deleted account", async t => {
  const { db, owner, staff, login, single } = await fixture(t);
  const desk = await login("desk");
  const user = "user:" + staff;
  const block = randomUUID();
  const car = await single("car:v2");
  await db.execute({
    sql: "INSERT INTO vehicle_blocks VALUES (?,'v2','2027-03-01T10:00','2027-03-02T10:00','Test','2027-03-01')",
    args: [block],
  });
  assert.equal(await deleteSingleRecord(db, owner, car), "stale");
  for (const key of ["car:v1", "car:v2"]) {
    assert.equal(await deleteSingleRecord(db, owner, await single(key)), "linked");
  }
  assert.equal(await deleteSingleRecord(db, owner, await single("block:" + block)), "deleted");
  await db.execute("INSERT INTO fleet_photos VALUES ('sample','v2',X'0102')");
  assert.equal(await deleteSingleRecord(db, owner, car), "stale");
  assert.equal(await deleteSingleRecord(db, owner, await single("car:v2")), "deleted");
  assert.equal((await db.execute("SELECT * FROM fleet_photos")).rows.length, 0);
  const prior = await single(user);
  await db.execute("UPDATE staff_users SET revision=revision+1 WHERE username='desk'");
  assert.equal(await deleteSingleRecord(db, owner, prior), "stale");
  assert.equal(await deleteSingleRecord(db, owner, await single(user)), "deleted");
  assert.equal(await sessionUser(db, desk), null);
  assert.equal((await sessionUser(db, owner))?.id, "superadmin");
  assert.equal((await db.execute("PRAGMA foreign_key_check")).rows.length, 0);
});
