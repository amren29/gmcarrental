import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test, type TestContext } from "node:test";
import { createClient } from "@libsql/client";
import { initialize } from "../src/lib/server/database";
import { handleEnquiry, listEnquiries, deleteEnquiry } from "../src/lib/server/enquiries";
import { dispatchAlert, getAlertSettings, saveAlertSettings } from "../src/lib/server/enquiry-alerts";
import { CloudError } from "../src/lib/server/whatsapp-cloud";

const admin = { id: "manager", revision: 0 };
const owner = { id: "superadmin", revision: 0 };
const settings = { number: "012 345 6789", enabled: true, revision: 0 };
const origin = "https://example.test";
const guest = { name: "Guest", contact: "customer@example.test", message: "Can I request a car?" };

async function setup(t: TestContext, ready = true) {
  for (const key of Object.keys(process.env)) if (key.startsWith("GM_WHATSAPP_")) delete process.env[key];
  if (ready) {
    process.env.GM_WHATSAPP_PHONE_ID = "12345";
    process.env.GM_WHATSAPP_TOKEN = "test-stub-only";
    process.env.GM_WHATSAPP_TEMPLATE_ENQUIRY = "gm_enquiry";
  }
  const db = await initialize(createClient({ url: "file::memory:" }));
  t.after(() => db.close());
  await db.execute("INSERT INTO staff_users(id, name, username, role, password_hash) VALUES " +
    "('manager','manager','manager','admin',''),('desk','desk','desk','staff',''),('superadmin','owner','owner','admin','')");
  const calls: { number: string; reference: string }[] = [];
  const sender = async (input: { number: string; reference: string }) => {
    calls.push(input);
    return { messageId: "wamid.test" };
  };
  const queue: string[] = [];
  const send = (requestId = randomUUID(), data = guest) => handleEnquiry(new Request(origin + "/api/enquiries", {
    method: "POST", body: JSON.stringify({ requestId, ...data }), headers: { origin, "content-type": "application/json" },
  }), db, (_client, reference) => { queue.push(reference); });
  const status = async () => (await listEnquiries(db, "open", 1)).items[0]?.alertStatus;
  return { db, calls, sender, queue, send, status };
}

test("private settings default off and only active administrators can change a current revision", async t => {
  const { db, send, queue, status } = await setup(t);
  assert.deepEqual(await getAlertSettings(db), { number: "", enabled: false, ready: true, revision: 0 });
  const request = randomUUID();
  assert.equal((await send(request)).status, 201);
  assert.equal(await status(), undefined);
  for (const actor of [{ ...admin, revision: 1 }, { id: "desk", revision: 0 }]) {
    await assert.rejects(saveAlertSettings(db, actor, settings));
  }
  for (const number of ["", "000", "customer@example.test", "6012#3456789"]) {
    await assert.rejects(saveAlertSettings(db, admin, { ...settings, number }));
  }
  await saveAlertSettings(db, admin, settings);
  await initialize(db);
  await assert.rejects(saveAlertSettings(db, admin, settings));
  assert.deepEqual(await getAlertSettings(db), { number: "60123456789", enabled: true, ready: true, revision: 1 });
  await send(request);
  assert.deepEqual(queue, []);
  await saveAlertSettings(db, owner, { revision: 1, number: "", enabled: false });
  assert.equal((await getAlertSettings(db)).enabled, false);
});

test("one saved enquiry triggers one reference-only alert, even on concurrent requests or tasks", async t => {
  const { db, sender, calls, send, queue, status } = await setup(t);
  await saveAlertSettings(db, admin, settings);
  const request = randomUUID();
  const results = await Promise.all([send(request), send(request)]);
  const { reference } = await results[0].json();
  assert.deepEqual(await results[1].json(), { reference });
  assert.equal((await send(request, { ...guest, message: "Changed question" })).status, 409);
  assert.equal((await send(randomUUID(), { ...guest, number: "0123123123" } as typeof guest)).status, 400);
  assert.ok(queue.includes(reference));
  assert.ok(queue.every(item => item === reference));
  assert.equal(await status(), "pending");
  await Promise.all([dispatchAlert(db, reference, sender), dispatchAlert(db, reference, sender)]);
  assert.deepEqual(calls, [{ number: "60123456789", reference }]);
  assert.equal(await status(), "accepted");
  await send(request);
  await dispatchAlert(db, reference, sender);
  assert.equal(calls.length, 1);
  assert.equal(await deleteEnquiry(db, owner, reference), true);
  assert.equal((await db.execute("SELECT * FROM enquiry_alerts")).rows.length, 0);
});

test("no sender or template still allows a saved preference and a successful enquiry", async t => {
  const { db, send, status, queue } = await setup(t, false);
  await saveAlertSettings(db, admin, settings);
  assert.equal((await getAlertSettings(db)).ready, false);
  assert.equal((await send()).status, 201);
  assert.deepEqual(queue, []);
  assert.equal(await status(), "skipped");
});

test("changing the destination before dispatch never forwards an earlier alert", async t => {
  const { db, send, status, sender, calls } = await setup(t);
  await saveAlertSettings(db, admin, settings);
  const { reference } = await (await send()).json();
  await saveAlertSettings(db, admin, { ...settings, number: "+60125559999", revision: 1 });
  await dispatchAlert(db, reference, sender);
  assert.equal(await status(), "skipped");
  assert.equal(calls.length, 0);
});

for (const uncertain of [false, true]) test("provider " + (uncertain ? "timeout" : "rejection") + " is recorded without sending twice", async t => {
  const { db, send, status, sender, calls } = await setup(t);
  await saveAlertSettings(db, admin, settings);
  const request = randomUUID();
  const { reference } = await (await send(request)).json();
  await dispatchAlert(db, reference, async () => { throw new CloudError("simulated", uncertain); });
  assert.equal(await status(), uncertain ? "uncertain" : "failed");
  assert.deepEqual(await (await send(request)).json(), { reference });
  await dispatchAlert(db, reference, sender);
  assert.equal(calls.length, 0);
});

test("resolving, opting out or deleting before dispatch cancels a pending alert", async t => {
  const { db, send, sender, calls, status } = await setup(t);
  await saveAlertSettings(db, admin, settings);
  const first = await (await send()).json();
  await db.execute({ sql: "UPDATE enquiries SET status='resolved' WHERE reference=?", args: [first.reference] });
  await dispatchAlert(db, first.reference, sender);
  assert.equal((await listEnquiries(db, "resolved", 1)).items[0].alertStatus, "skipped");
  const second = await (await send()).json();
  assert.equal(await deleteEnquiry(db, owner, second.reference), true);
  await dispatchAlert(db, second.reference, sender);
  const third = await (await send()).json();
  await saveAlertSettings(db, admin, { ...settings, revision: 1, enabled: false });
  await dispatchAlert(db, third.reference, sender);
  assert.equal(await status(), "skipped");
  assert.equal(calls.length, 0);
});

test("interrupted sends are marked unconfirmed and old unsent alerts do not fire later", async t => {
  const { db, send, sender, calls, status } = await setup(t);
  await saveAlertSettings(db, admin, settings);
  const { reference } = await (await send()).json();
  await db.execute("UPDATE enquiry_alerts SET created_at=1");
  assert.equal(await status(), "skipped");
  await dispatchAlert(db, reference, sender);
  assert.equal(calls.length, 0);
  await db.execute("UPDATE enquiry_alerts SET status='sending',attempted_at=1");
  assert.equal(await status(), "uncertain");
  await dispatchAlert(db, reference, sender);
  assert.equal(calls.length, 0);
});
