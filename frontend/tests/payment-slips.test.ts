import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { pathToFileURL } from "node:url";
import { createClient } from "@libsql/client";
import sharp from "sharp";
import { defaultTrip } from "../src/lib/rental";
import { deleteSingleRecord, readSingleCleanup } from "../src/lib/server/cleanup";
import { initialize } from "../src/lib/server/database";
import { deleteSlip, listSlips, readSlip, uploadSlip } from "../src/lib/server/payment-slips";
import { deletePayment, listPayments, readPayments, recordPayment } from "../src/lib/server/payments";
import { addManualBooking, addRequest, changeStatus, listRequests, lookupStatus } from "../src/lib/server/requests";
import { hashPassword, issueSession, revokeSession } from "../src/lib/server/security";
import { customerFields } from "./request-fields";

const origin = "https://gm.example.test";
const url = origin + "/admin/payments/slips";
async function fixture(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), "gm-slip-"));
  const db = createClient({ url: pathToFileURL(join(dir, "slips.db")).href });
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
  const request = { requestId: randomUUID(), vehicleId: "v3", revision: 0, trip: defaultTrip(new Date(Date.now() + 86_400_000)),
    source: "Phone", name: "Test renter", phone: "0120000123", addOnIds: [] };
  const { reference } = await addManualBooking(db, request);
  const upload = (file: File, ref = reference, note = "TEST-123") => {
    const body = new FormData();
    body.set("reference", ref);
    body.set("file", file);
    body.set("note", note);
    return new Request(url, { method: "POST", body, headers: { Origin: origin } });
  };
  const remove = (id: string, ref = reference) => new Request(url, {
    method: "DELETE", body: JSON.stringify({ reference: ref, id }),
    headers: { Origin: origin, "Content-Type": "application/json" },
  });
  return { db, owner, login, hash, request, reference, upload, remove };
}

async function image(width = 320, format: "png" | "jpeg" | "webp" = "png") {
  const bytes = await sharp({ create: { width, height: 450, channels: 3, background: "#222222" } })
    .withMetadata().toFormat(format).toBuffer();
  return new File([new Uint8Array(bytes)], "private-bank-details." + format, { type: "image/" + format });
}

test("slips are private, normalized, booking-specific and independent from the payment ledger", async t => {
  const { db, owner, reference, request, upload, remove } = await fixture(t);
  const track = () => lookupStatus(db, { reference, phone: request.phone });
  const before = await track();
  const initial = await readPayments(db, reference);
  const saved = await uploadSlip(db, owner, upload(await image(2200, "jpeg")));
  assert.equal(saved.slips.length, 1);
  assert.equal(saved.canDelete, true);
  assert.equal(saved.slips[0].note, "TEST-123");
  assert.doesNotMatch(JSON.stringify(saved), /private-bank-details|password|data:image/);
  const { id } = saved.slips[0];
  const bytes = await readSlip(db, owner, reference, id);
  assert.ok(bytes.byteLength <= 480 * 1024);
  const meta = await sharp(bytes).metadata();
  assert.equal(meta.format, "webp");
  assert.equal(meta.exif, undefined);
  assert.ok(meta.width <= 1800);
  assert.deepEqual(await readPayments(db, reference), initial);
  assert.deepEqual(await track(), before);
  const other = await addManualBooking(db, { ...request, requestId: randomUUID(), vehicleId: "v1" });
  assert.deepEqual((await listSlips(db, owner, other.reference)).slips, []);
  await assert.rejects(readSlip(db, owner, other.reference, id), { status: 404 });
  await assert.rejects(deleteSlip(db, owner, remove(id, other.reference)), { status: 404 });
  assert.deepEqual((await deleteSlip(db, owner, remove(id))).slips, []);
  await assert.rejects(readSlip(db, owner, reference, id), { status: 404 });
  assert.deepEqual(await readPayments(db, reference), initial);
});

test("active staff can attach slips but only the Super Admin may remove one", async t => {
  const { db, owner, login, hash, reference, upload, remove } = await fixture(t);
  const file = await image();
  await assert.rejects(uploadSlip(db, "", upload(file)), { status: 401 });
  await assert.rejects(listSlips(db, "", reference), { status: 401 });
  for (const role of ["staff", "admin"] as const) {
    await db.execute({
      sql: "INSERT INTO staff_users(id, username, name, role, password_hash) VALUES (?, ?, 'Slip tester', ?, ?)",
      args: [randomUUID(), role, role, hash],
    });
    const token = await login(role);
    const result = await uploadSlip(db, token, upload(file));
    assert.equal(result.canDelete, false);
    const { id } = result.slips[0];
    await assert.rejects(deleteSlip(db, token, remove(id)), { status: 403 });
    await revokeSession(db, token);
    await assert.rejects(readSlip(db, token, reference, id), { status: 401 });
    await assert.rejects(uploadSlip(db, token, upload(file)), { status: 401 });
    const wrongOrigin = remove(id);
    wrongOrigin.headers.set("origin", "https://other.example.test");
    await assert.rejects(deleteSlip(db, owner, wrongOrigin), { status: 403 });
    assert.equal((await deleteSlip(db, owner, remove(id))).slips.length, 0);
  }
});

test("bad uploads, excess images, pending requests and stale cleanup selections are rejected", async t => {
  const { db, owner, request, reference, upload } = await fixture(t);
  const file = await image();
  const crossSite = upload(file);
  crossSite.headers.set("origin", "https://other.example.test");
  await assert.rejects(uploadSlip(db, owner, crossSite), { status: 403 });
  await assert.rejects(uploadSlip(db, owner, upload(new File(["<svg/>"], "bad.png", { type: "image/png" }))), { status: 400 });
  await assert.rejects(uploadSlip(db, owner, upload(new File([file], "wrong.jpg", { type: "image/jpeg" }))), { status: 400 });
  await assert.rejects(uploadSlip(db, owner, upload(new File([new Uint8Array(3 * 1024 * 1024 + 1)], "large.png", { type: "image/png" }))), { status: 413 });
  await assert.rejects(uploadSlip(db, owner, upload(file, reference, "x".repeat(81))), { status: 400 });
  assert.equal((await listSlips(db, owner, reference)).slips.length, 0);
  const pending = await addRequest(db, {
    requestId: randomUUID(), ...customerFields, name: request.name, phone: request.phone,
    vehicleId: "v1", revision: 0, trip: request.trip,
  });
  await assert.rejects(uploadSlip(db, owner, upload(file, pending.reference)), { status: 409 });
  assert.equal(await changeStatus(db, pending.reference, "declined"), "updated");
  await assert.rejects(uploadSlip(db, owner, upload(file, pending.reference)), { status: 409 });
  const key = "booking:" + reference;
  const review = () => readSingleCleanup(db, owner, key);
  const cleanup = (version?: string) => deleteSingleRecord(db, owner, { key, confirmation: "DELETE", version });
  const old = await review();
  await uploadSlip(db, owner, upload(file));
  await assert.rejects(uploadSlip(db, owner, upload(file)), { status: 409 });
  assert.equal(await cleanup(old?.version), "stale");
  for (let i = 0; i < 4; i++) await uploadSlip(db, owner, upload(await image(400 + i, "webp")));
  await assert.rejects(uploadSlip(db, owner, upload(await image(500))), { status: 409 });
  assert.equal((await listSlips(db, owner, reference)).slips.length, 5);
  assert.equal(await cleanup((await review())?.version), "deleted");
  assert.equal((await db.execute("SELECT 1 FROM booking_payment_slips")).rows.length, 0);
});

for (const correction of [false, true]) {
  test("cancelled booking stays accessible with just a slip" + (correction ? " after voiding the last payment" : ""), async t => {
    const { db, owner, upload, remove, reference } = await fixture(t);
    const { slips } = await uploadSlip(db, owner, upload(await image()));
    const requestId = randomUUID();
    if (correction) {
      const { version } = await readPayments(db, reference);
      await recordPayment(db, { reference, requestId, version, amount: "20.50", method: "Cash",
        paidOn: "2025-01-01", kind: "advance" });
    }
    assert.equal(await changeStatus(db, reference, "cancelled"), "updated");
    if (correction) {
      const { version } = await readPayments(db, reference);
      await deletePayment(db, owner, { reference, entryId: requestId, version, reason: "Duplicate deposit" });
    }
    const records = await listPayments(db, "all", reference, 1);
    assert.deepEqual(records.items.map(b => b.reference), [reference]);
    assert.deepEqual(records.totals, { paid: 0, held: 0, balance: 0, refunds: 0 });
    assert.equal((await listPayments(db, "paid", reference, 1)).items.length, 0);
    assert.ok((await listRequests("cancelled", 1, db, reference)).items[0].payment);
    await deleteSlip(db, owner, remove(slips[0].id));
    assert.equal((await listPayments(db, "all", reference, 1)).items.length, 0);
    assert.equal((await listRequests("cancelled", 1, db, reference)).items[0].payment, null);
  });
}
