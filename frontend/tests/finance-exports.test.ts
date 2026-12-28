import { test } from "node:test";
import assert from "node:assert/strict";
import { unzipSync, strFromU8 } from "fflate";
import { PDFDocument } from "pdf-lib";
import type { FinanceReport, FinanceTransaction } from "../src/lib/finance";
import { financeXlsx } from "../src/lib/server/finance-xlsx";
import { financePdf } from "../src/lib/server/finance-pdf";

const base = {
  reference: "GM-0123456789AB", customer: "Aina Lim 林美玲", vehicle: "Toyota Vios",
  date: "2026-01-02", method: "Cash",
} as const;
const totals = { advance: 3500, rental: 10000, refund: 1234, net: 12266, security: 5000, release: 1000, count: 5 };
const fixture: FinanceReport = {
  from: base.date, to: base.date, group: "day", today: "2026-01-12",
  totals, periods: [{ ...totals, key: base.date }], methods: [{ ...totals, key: base.method }],
  vehicles: [{ ...totals, key: base.vehicle }],
  transactions: (["advance", "rental", "refund", "security", "release"] as const)
    .map(kind => ({ ...base, kind, amount: totals[kind] })),
  outstanding: [{ reference: base.reference, customer: base.customer, vehicle: base.vehicle,
    pickupDate: "2026-02-02", total: 36000, paid: totals.net, balance: 36000 - totals.net }],
  balanceDue: 36000 - totals.net, securityHeld: 4000, refundsDue: 0,
};

test("Excel workbook contains daily and current data with numeric RM cells, literal text and separate security", async () => {
  const transactions = fixture.transactions.map(tx => ({ ...tx, customer: "=1+1 & <rent> 林美玲" }));
  const archive = unzipSync(await financeXlsx({ ...fixture, transactions }));
  const file = (path: string) => strFromU8(archive["xl/" + path + ".xml"]);
  for (const name of ["Overview", "Daily", "Methods", "Vehicles", "Transactions", "Outstanding"]) {
    assert.ok(file("workbook").includes(`name="${name}"`));
  }
  const sheet = (n: number) => file("worksheets/sheet" + n);
  assert.match(sheet(1), /<v>122\.66<\/v>/);
  assert.match(sheet(2), /<v>12\.34<\/v>/);
  assert.match(sheet(3), /Cash/);
  assert.match(sheet(4), /Toyota Vios/);
  assert.ok(sheet(5).includes("=1+1 &amp; &lt;rent&gt; 林美玲"));
  assert.doesNotMatch(sheet(5), /<f[\s>]/);
  assert.match(sheet(5), /r="G6"[^>]* t="n"><v>-12\.34<\/v>/);
  assert.match(sheet(5), /r="H8"[^>]* t="n"><v>-10\.00<\/v>/);
  assert.match(sheet(6), /2026-01-12/);
  assert.match(sheet(6), /<v>237\.34<\/v>/);
  const monthly = unzipSync(await financeXlsx({ ...fixture, group: "month", periods: [{ ...totals, key: "2026-01" }] }));
  assert.match(strFromU8(monthly["xl/workbook.xml"]), /name="Monthly"/);
  assert.match(strFromU8(monthly["xl/worksheets/sheet2.xml"]), />2026-01<\/t>/);
});

test("finance PDF renders Unicode customer names and paginates a long ledger", async () => {
  const transactions: FinanceTransaction[] = Array.from({ length: 52 }, (_, i) => fixture.transactions[i % 5]);
  const doc = await PDFDocument.load(await financePdf({ ...fixture, transactions }));
  assert.ok(doc.getPageCount() >= 3);
  assert.equal(doc.getAuthor(), "GM Car Rental");
  assert.ok(doc.getTitle()?.includes(base.date));
});

test("empty finance exports still render, with no phantom customer rows", async () => {
  const empty: FinanceReport = {
    ...fixture, methods: [], vehicles: [], transactions: [], outstanding: [], periods: [],
    totals: { advance: 0, rental: 0, refund: 0, net: 0, security: 0, release: 0, count: 0 },
    securityHeld: 0, balanceDue: 0,
  };
  const doc = await PDFDocument.load(await financePdf(empty));
  assert.ok(doc.getPageCount() > 0);
  const workbook = unzipSync(await financeXlsx(empty));
  assert.doesNotMatch(strFromU8(workbook["xl/worksheets/sheet5.xml"]), /<row r="4"/);
});
