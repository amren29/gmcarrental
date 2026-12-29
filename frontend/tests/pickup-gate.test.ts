import { strict as assert } from "node:assert";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { pathToFileURL } from "node:url";
import { createClient } from "@libsql/client";
import type { PaymentKind } from "../src/lib/payments";
import { defaultTrip, malaysiaToday } from "../src/lib/rental";
import { initialize } from "../src/lib/server/database";
import { readPayments, recordPayment } from "../src/lib/server/payments";
import { addManualBooking, listRequests, lookupStatus, recordHandover } from "../src/lib/server/requests";
import { digest, revokeSession } from "../src/lib/server/security";
import { settleForPickup } from "./pickup-payments";

const readings = { odometer: 1100, fuel: 92, early: true };
const reason = "Company invoice payable on return";

async function fixture(t: TestContext, deposit = 200) {
  const dir = await mkdtemp(join(tmpdir(), "gm-pickup-"));
  const db = await initialize(createClient({ url: pathToFileURL(join(dir, "gate.db")).href }));
  t.after(async () => { db.close(); await rm(dir, { recursive: true, force: true }); });
  const phone = "0120002222";
  const { reference } = await addManualBooking(db, {
    requestId: randomUUID(), source: "Phone", name: "Test rental", phone,
    vehicleId: "v3", trip: defaultTrip(new Date(Date.now() + 86_400_000)), revision: 0, addOnIds: ["a1"], depositOverride: deposit,
  }, true);
  const read = async () => (await listRequests("all", 1, db, reference)).items[0];
  const ledger = () => readPayments(db, reference);
  const pay = async (kind: PaymentKind, amount: string) => recordPayment(db, {
    reference, version: (await ledger()).version, requestId: randomUUID(),
    kind, amount, method: "Cash", paidOn: malaysiaToday(),
  });
  const login = async (id: string, role: "staff" | "admin") => {
    const token = randomBytes(32).toString("hex");
    await db.batch([{
      sql: "INSERT INTO staff_users(id, name, username, role, password_hash) VALUES (?, ?, ?, ?, ?)",
      args: [id, "Test " + id, id, role, randomUUID()],
    }, {
      sql: "INSERT INTO staff_user_sessions(user_id, digest, expires) VALUES (?, ?, ?)",
      args: [id, digest(token).toString("hex"), Date.now() + 120000],
    }], "write");
    return token;
  };
  const pickup = async (token?: string, why = reason, version?: string) =>
    recordHandover(db, reference, "pickup", readings, version ?? (await read()).staffVersion,
      token ? { token, reason: why } : undefined);
  return { db, phone, reference, ledger, pay, read, login, pickup };
}

test("full rental including extras and deposit must be covered separately, down to the last sen", async t => {
  const { db, reference, read, pickup, pay } = await fixture(t);
  assert.equal(await pickup(), "payment");
  await pay("advance", "255");
  await pay("security", "200");
  assert.equal(await pickup(), "payment");
  await pay("rental", "45");
  const paid = await read();
  await pay("refund", "0.01");
  assert.equal(await pickup(undefined, reason, paid.staffVersion), "stale");
  assert.equal(await pickup(), "payment");
  await pay("rental", "0.01");
  await pay("release", "0.01");
  assert.equal(await pickup(), "payment");
  assert.equal((await read()).status, "confirmed");
  await settleForPickup(db, reference);
  assert.equal(await pickup(), "updated");
  assert.equal((await read()).pickup?.override, undefined);
});

test("a zero agreed security deposit needs only the rental and older writers cannot bypass the gate", async t => {
  const { db, reference, pickup, pay } = await fixture(t, 0);
  await initialize(db);
  const old = await db.execute({
    sql: "INSERT INTO rental_handovers(reference,out_at,out_km,out_fuel,out_notes) VALUES(?,datetime('now'),1,100,'')",
    args: [reference],
  });
  assert.equal(old.rowsAffected, 0);
  await pay("rental", "300");
  assert.equal(await pickup(), "updated");
});

test("forged, ordinary admin, staff, revoked and incomplete overrides never authorize a pickup", async t => {
  const { db, login, pickup, read } = await fixture(t);
  for (const token of [randomBytes(32).toString("hex"), await login("desk", "staff"), await login("manager", "admin")]) {
    assert.equal(await pickup(token), "denied");
  }
  const owner = await login("superadmin", "admin");
  for (const why of ["  ", "...", "x".repeat(301)]) assert.equal(await pickup(owner, why), "override-invalid");
  await revokeSession(db, owner);
  assert.equal(await pickup(owner), "denied");
  assert.equal((await read()).status, "confirmed");
  assert.equal((await db.execute("SELECT * FROM pickup_payment_overrides")).rows.length, 0);
});

test("a failed override leaves no authorization, an approved exception stays private and returns stay open", async t => {
  const { db, login, reference, phone, read, pickup, ledger, pay } = await fixture(t);
  const token = await login("superadmin", "admin");
  const before = await read();
  await pay("advance", "100");
  assert.equal(await pickup(token, reason, before.staffVersion), "stale");
  assert.equal(await recordHandover(db, reference, "pickup", { ...readings, early: false },
    (await read()).staffVersion, { token, reason }), "invalid");
  assert.equal((await db.execute("SELECT * FROM pickup_payment_overrides")).rows.length, 0);
  assert.equal(await pickup(), "payment");
  assert.equal(await pickup(token), "updated");
  const item = await read();
  assert.equal(item.status, "active");
  assert.deepEqual(item.pickup?.override, { name: "Test superadmin", username: "superadmin", reason,
    balance: 20000, depositDue: 20000 });
  assert.equal((await ledger()).entries.length, 1);
  assert.equal(item.payment?.balance, 20000);
  assert.equal(item.payment?.depositDue, 20000);
  assert.ok(!JSON.stringify(await lookupStatus(db, { reference, phone })).includes(reason));
  await db.execute("UPDATE staff_users SET name='Changed' WHERE id='superadmin'");
  assert.equal(await recordHandover(db, reference, "return", readings, item.staffVersion), "updated");
  assert.deepEqual((await read()).pickup?.override, item.pickup?.override);
  await db.execute({ sql: "DELETE FROM rental_handovers WHERE reference=?", args: [reference] });
  assert.equal((await db.execute("SELECT * FROM pickup_payment_overrides")).rows.length, 0);
  assert.equal(await pickup(), "payment");
});
