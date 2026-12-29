import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test, type TestContext } from "node:test";
import { createClient } from "@libsql/client";
import { initialize } from "../src/lib/server/database";
import { deleteEnquiry, handleEnquiry, listEnquiries, setEnquiryStatus } from "../src/lib/server/enquiries";
import { checkLimit } from "../src/lib/server/security";

const origin = "https://example.test";
const guest = { name: " Nur ", contact: " 012 345 6789 ", message: "Can I collect the car\r\nat the airport?" };
const staff = { id: "desk", revision: 0 };
const admin = { id: "manager", revision: 0 };
const owner = { id: "superadmin", revision: 0 };

async function setup(t: TestContext) {
  const db = await initialize(createClient({ url: "file::memory:" }));
  t.after(() => db.close());
  for (const { id } of [staff, admin, owner]) {
    await db.execute({
      sql: "INSERT INTO staff_users(id, name, username, role, password_hash) VALUES (?,?,?,?,'')",
      args: [id, id, id, id === staff.id ? "staff" : "admin"],
    });
  }
  const send = (body: unknown, headers: Record<string, string> = {}) => handleEnquiry(
    new Request(origin + "/api/enquiries", {
      method: "POST", body: JSON.stringify(body),
      headers: { origin, "content-type": "application/json", ...headers },
    }), db);
  return { db, send };
}

test("a contact enquiry survives restart, retries once and never creates a booking", async t => {
  const { db, send } = await setup(t);
  const request = { ...guest, requestId: randomUUID() };
  const results = await Promise.all([send(request), send(request)]);
  for (const response of results) {
    assert.equal(response.status, 201);
    assert.equal(response.headers.get("cache-control"), "no-store");
  }
  const { reference } = await results[0].json();
  assert.match(reference, /^EN-[A-F0-9]{12}$/);
  assert.deepEqual(await results[1].json(), { reference });
  const conflict = await send({ ...request, message: "Different question" });
  assert.equal(conflict.status, 409);
  assert.deepEqual(Object.keys(await conflict.json()), ["error"]);
  await initialize(db);
  const open = await listEnquiries(db, "open", 1);
  assert.equal(open.total, 1);
  assert.equal(open.openCount, 1);
  assert.deepEqual(open.items[0], {
    reference, name: "Nur", contact: "012 345 6789", message: "Can I collect the car\nat the airport?",
    createdAt: new Date(open.items[0].createdAt).toISOString(),
  });
  assert.equal((await db.execute("SELECT reference FROM rental_requests")).rows.length, 0);
});

test("invalid bodies, cross-origin requests and oversized requests never reach the inbox", async t => {
  const { db, send } = await setup(t);
  const valid = { ...guest, requestId: randomUUID() };
  for (const changes of [
    { requestId: "bad" }, { name: " " }, { name: "bad\nname" }, { name: "N".repeat(81) },
    { contact: "test@invalid" }, { contact: "12345" }, { contact: "q@example.test\nBcc:spam@example.test" },
    { message: "too" }, { message: "a".repeat(1501) }, { status: "resolved" },
  ]) {
    const response = await send({ ...valid, ...changes });
    assert.equal(response.status, 400);
    assert.deepEqual(Object.keys(await response.json()), ["error"]);
  }
  assert.equal((await send(valid, { origin: "https://elsewhere.test" })).status, 403);
  assert.equal((await send(valid, { "sec-fetch-site": "cross-site" })).status, 403);
  assert.equal((await send(valid, { "content-type": "text/plain" })).status, 415);
  assert.equal((await send({ ...valid, message: "x".repeat(12100) })).status, 413);
  assert.equal((await send(valid)).status, 429);
  assert.equal(await checkLimit(db, new Headers(), "request"), true);
  assert.equal((await listEnquiries(db, "open", 1)).total, 0);
});

test("staff can resolve and reopen enquiries while only the active Super Admin can delete", async t => {
  const { db, send } = await setup(t);
  const { reference } = await (await send({ ...guest, requestId: randomUUID(), contact: "customer@example.test" })).json();
  assert.equal(await setEnquiryStatus(db, staff, reference, "resolved"), true);
  assert.equal(await setEnquiryStatus(db, staff, reference, "resolved"), false);
  const resolved = await listEnquiries(db, "resolved", 1);
  assert.equal(resolved.items[0].contact, "customer@example.test");
  assert.equal(resolved.openCount, 0);
  assert.equal(await setEnquiryStatus(db, admin, reference, "open"), true);
  await db.execute("UPDATE staff_users SET active=0 WHERE id='desk'");
  await db.execute("UPDATE staff_users SET revision=1 WHERE role='admin'");
  for (const actor of [staff, admin, owner, { id: "missing", revision: 0 }]) {
    assert.equal(await setEnquiryStatus(db, actor, reference, "resolved"), false);
    assert.equal(await deleteEnquiry(db, actor, reference), false);
  }
  assert.equal(await deleteEnquiry(db, { ...admin, revision: 1 }, reference), false);
  assert.equal(await deleteEnquiry(db, { ...owner, revision: 1 }, reference), true);
  assert.equal(await deleteEnquiry(db, { ...owner, revision: 1 }, reference), false);
  assert.equal((await listEnquiries(db, "open", 1)).total, 0);
});

test("an unavailable inbox never returns a false success or database details", async t => {
  const { db, send } = await setup(t);
  await db.execute("DROP TABLE enquiries");
  const response = await send({ ...guest, requestId: randomUUID() });
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.doesNotMatch(await response.text(), /SQL|table|012 345/);
});

test("the inbox keeps a stable order for same-time enquiries and clamps old page links", async t => {
  const { db } = await setup(t);
  await db.batch(Array.from({ length: 21 }, (_, index) => ({
    sql: "INSERT INTO enquiries(reference, request_id, name, contact, message, created_at) VALUES (?,?,?,?,?,?)",
    args: ["EN-" + String(index).padStart(12, "0"), randomUUID(), guest.name, guest.contact,
      guest.message, "2026-12-29T00:00:00.000Z"],
  })), "write");
  const first = await listEnquiries(db, "open", -1);
  assert.equal(first.page, 1);
  assert.equal(first.items.length, 20);
  assert.equal(first.items[0].reference, "EN-000000000020");
  const last = await listEnquiries(db, "open", 50);
  assert.equal(last.page, 2);
  assert.equal(last.items.length, 1);
  assert.equal(last.items[0].reference, "EN-000000000000");
  assert.equal(await setEnquiryStatus(db, staff, last.items[0].reference, "resolved"), true);
  const clamped = await listEnquiries(db, "open", 2);
  assert.equal(clamped.page, 1);
  assert.equal(clamped.openCount, 20);
  assert.equal(clamped.pages, 1);
});
