import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { pathToFileURL } from "node:url";
import { createClient } from "@libsql/client";
import type { PaymentKind, PaymentMethod } from "../src/lib/payments";
import { defaultTrip } from "../src/lib/rental";
import { initialize } from "../src/lib/server/database";
import { getFinanceReport, parseFinanceRange } from "../src/lib/server/finance";
import { deletePayment, editPayment, listPayments, readPayments, recordPayment } from "../src/lib/server/payments";
import { addManualBooking, changeStatus } from "../src/lib/server/requests";
import { hashPassword, issueSession } from "../src/lib/server/security";

const now = new Date("2025-02-02T16:40:00Z"); // 3 February in Sabah.
const zero = { count: 0, advance: 0, rental: 0, refund: 0, net: 0, security: 0, release: 0 };

async function fixture(t: TestContext) {
  const directory = await mkdtemp(join(tmpdir(), "gm-finance-"));
  const db = createClient({ url: pathToFileURL(join(directory, "test.db")).href });
  t.after(async () => {
    db.close();
    await rm(directory, { recursive: true, force: true });
  });
  const password = randomBytes(24).toString("hex");
  await initialize(db, await hashPassword(password));
  const owner = await issueSession(db, "superadmin", password);
  assert.ok(owner);
  const book = async (vehicleId: string, name: string) => (await addManualBooking(db, {
    requestId: randomUUID(), vehicleId, name, revision: 0, source: "Phone",
    phone: "0120000088", notes: "Private booking note", trip: defaultTrip(new Date(Date.now() + 86_400_000)), addOnIds: [],
  })).reference;
  const read = (reference: string) => readPayments(db, reference);
  const pay = async (reference: string, paidOn: string, kind: PaymentKind, amount: string, method: PaymentMethod = "Cash") => {
    const requestId = randomUUID();
    await recordPayment(db, {
      reference, requestId, version: (await read(reference)).version, paidOn, kind, amount, method,
      note: "Private payment note",
    });
    return requestId;
  };
  const report = (from: string, to: string, group: "day" | "month" = "day") =>
    getFinanceReport(db, { from, to, group }, now);
  return { db, owner, book, read, pay, report };
}

test("report filters use Sabah dates and reject ambiguous, future, invalid and oversized ranges", () => {
  assert.deepEqual(parseFinanceRange({}, now), { from: "2025-02-01", to: "2025-02-03", group: "day" });
  const year = { from: "2024-01-01", to: "2024-12-31", group: "month" };
  assert.deepEqual(parseFinanceRange(year, now), year);
  for (const params of [
    { ...year, to: "2025-01-01" }, { ...year, to: "2024-02-30" },
    { ...year, from: "2024-1-02" }, { ...year, group: "week" },
    { ...year, from: "2024-11-03", to: "2024-11-02" },
    { ...year, from: "2025-02-03", to: "2025-02-04" },
    { ...year, from: ["2024-01-01", "2024-02-01"] }, { ...year, group: ["month", "day"] },
    { from: "2025-01-01" }, { to: "2025-01-31" },
  ]) assert.throws(() => parseFinanceRange(params, now), { status: 400 });
});

test("empty reports have zero totals, including empty months across a year boundary", async t => {
  const { report } = await fixture(t);
  const result = await report("2024-12-31", "2025-02-03", "month");
  assert.equal(result.today, "2025-02-03");
  assert.deepEqual(result.totals, zero);
  assert.deepEqual(result.periods, ["2024-12", "2025-01", "2025-02"].map(key => ({ key, ...zero })));
  assert.deepEqual(result.transactions, []);
  assert.deepEqual(result.outstanding, []);
  assert.deepEqual([result.balanceDue, result.refundsDue, result.securityHeld], [0, 0, 0]);
});

test("daily and monthly collections use inclusive payment dates and keep security outside net rent", async t => {
  const { book, pay, report, read } = await fixture(t);
  const a = await book("v1", "First renter");
  const b = await book("v3", "Second renter");
  await pay(a, "2024-12-30", "advance", "5.05");
  await pay(a, "2024-12-31", "advance", "30.01", "DuitNow QR");
  await pay(a, "2024-12-31", "security", "100");
  await pay(b, "2025-01-02", "rental", "75.20", "Bank transfer");
  await pay(a, "2025-01-02", "release", "10.50");
  await pay(a, "2025-01-03", "refund", "5.11");
  await pay(b, "2025-01-04", "rental", "12");
  const days = await report("2024-12-31", "2025-01-03");
  assert.deepEqual(days.totals, {
    count: 5, advance: 3001, rental: 7520, refund: 511, net: 10010, security: 10000, release: 1050,
  });
  assert.deepEqual(days.periods.map(p => [p.key, p.net, p.count]), [
    ["2024-12-31", 3001, 2], ["2025-01-01", 0, 0], ["2025-01-02", 7520, 2], ["2025-01-03", -511, 1],
  ]);
  assert.deepEqual(days.transactions.map(p => p.date), [
    "2025-01-03", "2025-01-02", "2025-01-02", "2024-12-31", "2024-12-31",
  ]);
  assert.ok(days.transactions.every(p => p.amount > 0));
  assert.equal(days.methods.find(m => m.key === "Cash")?.net, -511);
  assert.equal(days.methods.find(m => m.key === "Bank transfer")?.net, 7520);
  assert.equal(days.methods.find(m => m.key === "DuitNow QR")?.net, 3001);
  const vehicle = (await read(a)).booking.vehicleName;
  assert.equal(days.vehicles.find(v => v.key === vehicle + " · V1")?.net, 2490);
  assert.equal(days.vehicles.reduce((sum, row) => sum + row.net, 0), days.totals.net);
  const months = await report("2024-12-31", "2025-01-03", "month");
  assert.deepEqual(months.totals, days.totals);
  assert.deepEqual(months.periods.map(p => [p.key, p.net]), [["2024-12", 3001], ["2025-01", 7009]]);
  assert.doesNotMatch(JSON.stringify(days), /Private booking note|Private payment note|0120000088/);
  const independent = await initialize(createClient({ url: "file::memory:" }));
  t.after(() => independent.close());
  const empty = await getFinanceReport(independent, { from: days.from, to: days.to, group: "day" }, now);
  assert.deepEqual(empty.totals, zero);
  assert.deepEqual(empty.outstanding, []);
});

test("identical models remain separate in the vehicle totals and transaction ledger", async t => {
  const { db, book, pay, read, report } = await fixture(t);
  const a = await book("v1", "First customer");
  const b = await book("v3", "Second customer");
  const model = (await read(a)).booking.vehicleName;
  await db.execute({
    sql: "UPDATE rental_requests SET details=json_set(details,'$.vehicleName',?) WHERE reference=?",
    args: [model, b],
  });
  await pay(a, "2025-02-01", "advance", "10");
  await pay(b, "2025-02-02", "advance", "20");
  const result = await report("2025-02-01", "2025-02-03");
  assert.deepEqual(result.vehicles.map(v => [v.key, v.net]), [[model + " · V3", 2000], [model + " · V1", 1000]]);
  assert.deepEqual(result.transactions.map(r => r.vehicle), result.vehicles.map(v => v.key));
});

test("balances match Payments across all dates, including cancellations and security awaiting return", async t => {
  const { db, book, pay, read, report } = await fixture(t);
  const cancelled = await book("v1", "Cancelled renter");
  const due = await book("v3", "Outstanding renter");
  const settled = await book("v2", "Settled renter");
  await pay(cancelled, "2024-12-01", "advance", "25.60");
  await pay(cancelled, "2024-12-01", "security", "60");
  assert.equal(await changeStatus(db, cancelled, "cancelled"), "updated");
  await pay(cancelled, "2024-12-02", "refund", "5.60");
  await pay(cancelled, "2024-12-02", "release", "10");
  await pay(due, "2025-02-03", "rental", "32.40");
  await pay(settled, "2025-02-03", "rental", ((await read(settled)).booking.summary.total / 100).toFixed(2));
  const result = await report("2024-12-02", "2024-12-02");
  assert.equal(result.totals.net, -560);
  const { totals } = await listPayments(db, "all", "", 1);
  assert.deepEqual([result.balanceDue, result.securityHeld, result.refundsDue],
    [totals.balance, totals.held, totals.refunds]);
  assert.equal(result.securityHeld, 5000);
  assert.equal(result.refundsDue, 7000);
  const { booking } = await read(due);
  assert.deepEqual(result.outstanding, [{
    reference: due, customer: booking.name, vehicle: booking.vehicleName + " · V3", pickupDate: booking.trip.pickupDate,
    total: booking.summary.total, paid: 3240, balance: booking.summary.total - 3240,
  }]);
});

test("edits move cash into the corrected period and deleted entries disappear from every collection total", async t => {
  const { db, owner, book, pay, read, report } = await fixture(t);
  const reference = await book("v3", "Test renter");
  const entryId = await pay(reference, "2024-12-31", "rental", "30");
  const original = await read(reference);
  const edited = await editPayment(db, owner, {
    reference, entryId, version: original.version, paidOn: "2025-01-01",
    method: "Card", amount: "40.15", reason: "Private correction reason",
  });
  assert.deepEqual((await report("2024-12-31", "2024-12-31")).totals, zero);
  const january = await report("2025-01-01", "2025-01-01");
  assert.equal(january.totals.net, 4015);
  assert.equal(january.transactions[0].method, "Card");
  assert.doesNotMatch(JSON.stringify(january), /Private correction reason/);
  await deletePayment(db, owner, { reference, entryId, version: edited.version, reason: "Duplicate transaction" });
  const corrected = await report("2024-12-31", "2025-01-01");
  assert.deepEqual(corrected.totals, zero);
  assert.equal(corrected.balanceDue, original.booking.summary.total);
  assert.deepEqual(corrected.transactions, []);
});
