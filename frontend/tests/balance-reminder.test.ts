import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test, type TestContext } from "node:test";
import { createClient } from "@libsql/client";
import { dayLabel } from "../src/lib/format-trip";
import { formatSen, type PaymentKind } from "../src/lib/payments";
import { defaultTrip, malaysiaToday } from "../src/lib/rental";
import { balanceReminder } from "../src/lib/server/balance-reminder";
import { initialize } from "../src/lib/server/database";
import { readPayments, recordPayment } from "../src/lib/server/payments";
import { addManualBooking, addRequest, changeStatus } from "../src/lib/server/requests";
import { customerFields } from "./request-fields";

async function fixture(t: TestContext) {
  const db = await initialize(createClient({ url: "file::memory:" }));
  t.after(() => db.close());
  const request = {
    requestId: randomUUID(), vehicleId: "v3", revision: 0, trip: defaultTrip(new Date(Date.now() + 86_400_000)),
    name: "Test driver", phone: "012-000 1654", addOnIds: [], notes: "Private staff note",
  };
  const { reference } = await addManualBooking(db, { ...request, source: "Phone" });
  const read = () => readPayments(db, reference);
  const pay = async (kind: PaymentKind, amount: string) => recordPayment(db, {
    reference, version: (await read()).version, requestId: randomUUID(),
    kind, amount, method: "Cash", paidOn: malaysiaToday(), note: "Private payment note",
  });
  const draft = (version?: string) => balanceReminder(db, reference, version);
  return { db, reference, draft, request, read, pay };
}

test("reminders use the current rental balance without deposits held separately, notes or automatic sends", async t => {
  const { db, reference, draft, read, pay } = await fixture(t);
  await pay("advance", "70.50");
  await pay("rental", "30.25");
  await pay("security", "100");
  await pay("refund", "5.50");
  const { booking } = await read();
  const reminder = await draft();
  assert.equal(reminder.number, "60120001654");
  for (const value of [reference, booking.vehicleName, dayLabel(booking.trip.pickupDate), dayLabel(booking.trip.returnDate),
    formatSen(booking.summary.total - 9525), "reply here for payment instructions"]) {
    assert.ok(reminder.text.includes(value));
  }
  assert.doesNotMatch(reminder.text, /security|deposit|private|account number/i);
  assert.deepEqual(await draft(reminder.version), reminder);
  assert.equal((await read()).entries.length, 4);
  assert.equal((await db.execute("SELECT COUNT(*) AS n FROM whatsapp_sends")).rows[0].n, 0);
});

test("a changed destination, amount or customer invalidates a reviewed reminder", async t => {
  const { db, draft, pay } = await fixture(t);
  const original = await draft();
  await db.execute("UPDATE payment_settings SET revision=revision+1, bank='Test bank', holder='Test company', account='00112233'");
  await assert.rejects(draft(original.version), { status: 409 });
  const bank = await draft();
  for (const field of ["Test bank", "Test company", "00112233", "transfer reference"]) {
    assert.ok(bank.text.includes(field));
  }
  await pay("rental", "12.34");
  await assert.rejects(draft(bank.version), { status: 409 });
  const partial = await draft();
  await db.execute("UPDATE rental_requests SET details=json_set(details, '$.phone', '0120001655')");
  await assert.rejects(draft(partial.version), { status: 409 });
  assert.equal((await draft()).number, "60120001655");
  await db.execute("UPDATE rental_requests SET details=json_remove(details, '$.phone')");
  await assert.rejects(draft(), { status: 422 });
});

test("paid, cancelled, pending and unrecognised bookings cannot generate reminders", async t => {
  const { db, reference, draft, request, pay, read } = await fixture(t);
  const { reference: pending } = await addRequest(db, {
    ...request, ...customerFields, vehicleId: "v1", requestId: randomUUID(),
  });
  await assert.rejects(balanceReminder(db, pending), { status: 409 });
  await assert.rejects(balanceReminder(db, "missing"), { status: 400 });
  await assert.rejects(balanceReminder(db, "GM-000000000000"), { status: 404 });
  await assert.rejects(draft("not-a-version"), { status: 400 });
  const reminder = await draft();
  await pay("rental", ((await read()).booking.summary.total / 100).toFixed(2));
  await assert.rejects(draft(reminder.version), { status: 409 });
  await assert.rejects(draft(), { status: 409 });
  await pay("refund", "10");
  const due = await draft();
  assert.equal(await changeStatus(db, reference, "cancelled"), "updated");
  await assert.rejects(draft(due.version), { status: 409 });
  await assert.rejects(draft(), { status: 409 });
});
