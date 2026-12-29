import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test, type TestContext } from "node:test";
import { createClient } from "@libsql/client";
import { defaultTrip, malaysiaToday } from "../src/lib/rental";
import { initialize } from "../src/lib/server/database";
import { getFinanceReport, parseFinanceRange } from "../src/lib/server/finance";
import { readPayments, recordPayment } from "../src/lib/server/payments";
import { addRequest, changeStatus, listRequests, withdrawRequest } from "../src/lib/server/requests";
import { customerFields } from "./request-fields";

async function fixture(t: TestContext, confirmed = true) {
  const db = await initialize(createClient({ url: "file::memory:" }));
  t.after(() => db.close());
  const phone = "0120001111";
  const { reference } = await addRequest(db, {
    ...customerFields, name: "Test driver", phone, requestId: randomUUID(), revision: 0,
    vehicleId: "v1", trip: defaultTrip(new Date(Date.now() + 86_400_000)),
  });
  if (confirmed) assert.equal(await changeStatus(db, reference, "confirmed"), "updated");
  const read = async () => (await listRequests("all", 1, db, reference)).items[0];
  // Use the same database clock as the save, even if a test crosses local midnight.
  const shift = (offset: string) => db.execute({
    sql: "UPDATE rental_requests SET starts = strftime('%Y-%m-%dT%H:%M', 'now', '+8 hours', ?) WHERE reference = ?",
    args: [offset, reference],
  });
  return { db, reference, phone, read, shift };
}

test("a cancellation at the 24-hour boundary cannot release the car or create a refund", async t => {
  const { db, reference, read, shift } = await fixture(t);
  for (const [kind, amount] of [["advance", "100"], ["security", "300"]]) {
    await recordPayment(db, {
      reference, version: (await readPayments(db, reference)).version, requestId: randomUUID(),
      kind, amount, method: "Cash", paidOn: malaysiaToday(),
    });
  }
  const reviewed = await read();
  await shift("+24 hours");
  const before = await readPayments(db, reference);
  assert.equal(before.booking.refundRestricted, true);
  assert.equal(await changeStatus(db, reference, "cancelled", reviewed.staffVersion), "cancellation-closed");
  assert.equal((await read()).status, "confirmed");
  assert.deepEqual(await readPayments(db, reference), before);
  const report = await getFinanceReport(db, parseFinanceRange({}));
  assert.deepEqual([report.totals.net, report.securityHeld, report.refundsDue], [10000, 30000, 0]);
});

test("the database rejects a late cancellation from an older deployment, even after pickup time", async t => {
  const { db, reference, read, shift } = await fixture(t);
  await initialize(db);
  for (const offset of ["+23 hours", "-1 hour"]) {
    await shift(offset);
    const result = await db.execute({
      sql: "UPDATE rental_requests SET status='cancelled' WHERE reference = ? AND status='confirmed'",
      args: [reference],
    });
    assert.equal(result.rowsAffected, 0);
    assert.equal(await changeStatus(db, reference, "cancelled"), "cancellation-closed");
    assert.equal((await read()).status, "confirmed");
  }
});

test("a confirmed booking more than 24 hours away can be cancelled", async t => {
  const { db, reference, read, shift } = await fixture(t);
  await shift("+1442 minutes");
  assert.equal(await changeStatus(db, reference, "cancelled", (await read()).staffVersion), "updated");
  assert.equal((await read()).status, "cancelled");
});

test("a pending customer can still withdraw a request within 24 hours", async t => {
  const { db, reference, phone, read, shift } = await fixture(t, false);
  await shift("+3 hours");
  await withdrawRequest(db, { reference, phone });
  assert.equal((await read()).status, "cancelled");
});
