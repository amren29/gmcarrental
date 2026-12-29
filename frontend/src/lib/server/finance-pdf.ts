import { PDFDocument, type PDFPage } from "pdf-lib";
import type { Breakdown, FinanceReport } from "../finance";
import { dayLabel } from "../format-trip";
import { formatSen, paymentKinds } from "../payments";
import { height, ink, lime, line, muted, pale, typography, white, width } from "./pdf/typography";

const left = 32;
const right = width - left;
const span = right - left;
const bottom = 783;
const value = (sen: number) => formatSen(sen).replace(/^RM /, "");
type Column = [title: string, width: number, numeric?: boolean];

function block(page: PDFPage, x: number, y: number, w: number, h: number, color = pale) {
  page.drawRectangle({ x, y: height - y - h, width: w, height: h, color });
}

export async function financePdf(report: FinanceReport): Promise<Uint8Array> {
  const { totals: t, from, to, today, transactions, outstanding } = report;
  const pdf = await PDFDocument.create();
  pdf.setAuthor("GM Car Rental");
  pdf.setCreator("GM Car Rental");
  pdf.setTitle("Finance report · " + from + " to " + to);
  const names = new Set(report.vehicles.map(v => v.key));
  for (const entry of [...transactions, ...outstanding]) {
    names.add(entry.customer);
    names.add(entry.vehicle);
  }
  const { text, wrap, characterNote } = await typography(pdf, Array.from(names));
  const period = from === to ? dayLabel(from) : dayLabel(from) + " to " + dayLabel(to);
  function newPage() {
    const p = pdf.addPage([width, height]);
    block(p, 0, 0, width, 71, ink);
    block(p, 0, 71, width, 3, lime);
    text(p, "GM", left, 35, 20, true, lime);
    text(p, "Car Rental", left + 37, 35, 16, true, white);
    text(p, "Finance report", right, 35, 21, true, white, true);
    text(p, "INTERNAL   /   SABAH   /   MYR", left, 54, 8.5, true, white);
    text(p, period, right, 54, 10, true, lime, true);
    return p;
  }
  let page = newPage();
  let y = 97;

  function amountBox(title: string, amount: number, x: number, top: number, w: number, dark = false) {
    block(page, x, top, w, 57, dark ? ink : pale);
    text(page, title, x + 10, top + 19, 9, true, dark ? white : muted);
    const label = formatSen(amount);
    let size = 15;
    while (size > 8 && wrap(label, w - 20, size, true).length > 1) size--;
    text(page, label, x + 10, top + 41, size, true, dark ? lime : ink);
  }

  text(page, "Collections", left, y + 10, 15, true);
  text(page, t.count + (t.count === 1 ? " transaction" : " transactions"), right, y + 10, 10, true, muted, true);
  y += 23;
  const third = (span - 12) / 3;
  amountBox("Net rental", t.net, left, y, third, true);
  amountBox("Security received", t.security, left + third + 6, y, third);
  amountBox("Security returned", t.release, left + 2 * third + 12, y, third);
  y += 75;
  text(page, "Net rental includes booking deposits and rental payments, less rental refunds.", left, y, 9, false, muted);
  text(page, "Refundable security deposits are tracked separately. All amounts are in RM.", left, y + 13, 9, false, muted);
  y += 40;
  text(page, "Current balances", left, y, 13, true);
  text(page, "All bookings as of " + dayLabel(today), right, y, 9, true, muted, true);
  y += 11;
  amountBox("Rental balance due", report.balanceDue, left, y, third);
  amountBox("Security held", report.securityHeld, left + third + 6, y, third);
  amountBox("Refunds due", report.refundsDue, left + 2 * third + 12, y, third);
  y += 77;

  // Measure every row before rendering so a wrapped customer or car name
  // never detaches from its amounts or crosses a page footer.
  function table(title: string, columns: Column[], rows: string[][], subtitle: string) {
    function section(continued: boolean) {
      text(page, title + (continued ? " (continued)" : ""), left, y + 12, 12.5, true);
      text(page, subtitle, left, y + 27, 8.5, false, muted);
      y += 36;
      draw(columns.map(([label]) => label), true);
    }
    function draw(cells: string[], header: boolean) {
      const lines = cells.map((cell, i) => {
        const [, w, numeric] = columns[i];
        let size = header ? 8 : 8.7;
        const bold = header || i === columns.length - 1;
        if (numeric && !header) {
          while (size > 6 && wrap(cell, w - 9, size, bold).length > 1) size -= 0.5;
        }
        return { values: cell.split("\n").flatMap(v => wrap(v, w - 9, size, bold)), size, bold };
      });
      const h = Math.max(...lines.map(c => c.values.length), 1) * 11 + 11;
      if (!header && y + h > bottom) {
        page = newPage();
        y = 90;
        section(true);
      }
      if (header) block(page, left, y, span, h, ink);
      let x = left;
      lines.forEach(({ values, size, bold }, i) => {
        const [, w, numeric] = columns[i];
        const pos = numeric ? x + w - 4.5 : x + 4.5;
        values.forEach((part, n) => {
          text(page, part, pos, y + 14 + n * 11, size, bold, header ? white : ink, numeric);
        });
        x += w;
      });
      y += h;
      if (!header) block(page, left, y, span, 0.65, line);
    }
    if (y + 114 > bottom) {
      page = newPage();
      y = 90;
    }
    section(false);
    if (!rows.length) {
      text(page, "No entries to show.", left + 5, y + 16, 9, false, muted);
      y += 23;
    }
    rows.forEach(row => draw(row, false));
    y += 20;
  }

  function breakdown(title: string, label: string, data: Breakdown[]) {
    table(title, [
      [label, 100], ["Entries", 43, true], ["Booking\ndeposits", 65, true], ["Rental\npayments", 65, true],
      ["Rental\nrefunds", 63, true], ["Security\nreceived", 64, true],
      ["Security\nreturned", 64, true], ["Net rental", 67, true],
    ], data.map(r => [
      label === "Day" ? dayLabel(r.key) : r.key, String(r.count), value(r.advance), value(r.rental),
      value(r.refund), value(r.security), value(r.release), value(r.net),
    ]), "By payment date in Sabah   /   Refund and return columns show amounts paid out.");
  }
  const daily = report.group === "day";
  breakdown(daily ? "Daily collections" : "Monthly collections", daily ? "Day" : "Month", report.periods);
  breakdown("Payment methods", "Method", report.methods);
  breakdown("Vehicle collections", "Vehicle", report.vehicles);
  table("Transaction ledger", [
    ["Payment date", 70], ["Booking / customer", 129], ["Vehicle", 121], ["Type / method", 111], ["Amount", 100, true],
  ], transactions.map(tx => [
    dayLabel(tx.date), tx.reference + "\n" + tx.customer, tx.vehicle, paymentKinds[tx.kind] + "\n" + tx.method,
    value(tx.kind === "refund" || tx.kind === "release" ? -tx.amount : tx.amount),
  ]), "Newest payments first   /   Refunds and security returns appear as negative amounts.");
  table("Outstanding rental balances", [
    ["Pick-up", 69], ["Booking / customer", 128], ["Vehicle", 104],
    ["Total", 75, true], ["Paid", 75, true], ["Balance due", 80, true],
  ], outstanding.map(b => [
    dayLabel(b.pickupDate), b.reference + "\n" + b.customer, b.vehicle, value(b.total), value(b.paid), value(b.balance),
  ]), "All bookings as of " + dayLabel(today) + "   /   Independent of the payment date filter.");

  const pages = pdf.getPages();
  pages.forEach((p, index) => {
    characterNote(p, left, 832);
    block(p, left, 798, span, 0.7, line);
    text(p, "GM Car Rental   /   Internal use only   /   Generated " + dayLabel(today) + " in Sabah", left, 816, 8.5, false, muted);
    text(p, (index + 1) + " / " + pages.length, right, 816, 9, true, muted, true);
  });
  return pdf.save();
}
