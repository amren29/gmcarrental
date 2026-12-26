import { PDFDocument, type PDFPage } from "pdf-lib";
import { dayLabel, timeLabel } from "../../format-trip";
import { formatSen, paymentKinds } from "../../payments";
import type { CustomerDocument } from "./data";
import { height, ink, lime, line, muted, pale, typography, white, width, type TypeTools } from "./typography";

const left = 38;
const right = width - left;
const span = right - left;
const middle = 307;

function block(page: PDFPage, x: number, top: number, w: number, h: number, color = pale) {
  page.drawRectangle({ x, y: height - top - h, width: w, height: h, color });
}

function rule(page: PDFPage, top: number) {
  block(page, left, top, span, 0.7, line);
}

function header(page: PDFPage, data: CustomerDocument, { text }: TypeTools) {
  block(page, 0, 0, width, 95, ink);
  block(page, 0, 94, width, 3, lime);
  // The site wordmark in vector form, with the same slant as the header logo.
  page.drawSvgPath("M35 0H17C11 0 6 4 4.5 10L2.75 17C1.25 23 4 27 10 27H28L32 11H18L16.75 16H23.75L22.5 21H12.5C10 21 8.9 19.4 9.5 17L11.25 10C11.85 7.6 13.75 6 16.25 6H33.5Z M31 27L38 0H46L50.7 13L62 0H70L63 27H56L60.2 11L47.5 25L42 11L38 27Z",
    { x: left, y: height - 24, scale: 0.94, color: lime });
  text(page, "Car Rental", left + 72, 47, 17, true, white);
  text(page, "Kota Kinabalu, Sabah  /  Malaysia", left, 69, 9.5, false, white);
  text(page, data.type === "invoice" ? "Invoice" : "Payment receipt", right, 48, 24, true, white, true);
  text(page, data.number, right, 69, 10, true, lime, true);

  text(page, "Booking", left, 124, 9, false, muted);
  text(page, data.booking.reference, left + 44, 124, 10, true);
  text(page, "Issued  " + dayLabel(data.issuedOn), right, 124, 10, false, muted, true);
  rule(page, 140);
}

function tripInfo(page: PDFPage, data: CustomerDocument, tools: TypeTools) {
  const { text, wrap } = tools;
  const { booking: { name, vehicleName, trip }, pickupLocation, returnLocation } = data;
  const customer = wrap(name, 243, 13, true);
  const car = wrap(vehicleName, 246, 13, true);
  text(page, data.type === "invoice" ? "BILL TO" : "CUSTOMER", left, 164, 9, true, muted);
  text(page, "VEHICLE", middle, 164, 9, true, muted);
  customer.forEach((s, i) => text(page, s, left, 185 + 17 * i, 13, true));
  car.forEach((s, i) => text(page, s, middle, 185 + 17 * i, 13, true));

  const y = 195 + Math.max(customer.length, car.length) * 17;
  const stops = [
    { x: left, label: "PICK-UP", date: trip.pickupDate, time: trip.pickupTime, place: pickupLocation },
    { x: middle, label: "RETURN", date: trip.returnDate, time: trip.returnTime, place: returnLocation },
  ];
  for (const stop of stops) {
    text(page, stop.label, stop.x, y, 9, true, muted);
    text(page, dayLabel(stop.date) + "  ·  " + timeLabel(stop.time), stop.x, y + 18, 11, true);
    text(page, stop.place, stop.x, y + 34, 9.8, false, muted);
  }
  return y + 58;
}

function invoice(page: PDFPage, data: CustomerDocument, tools: TypeTools, y: number) {
  const { text, wrap } = tools;
  const { summary } = data.booking;
  block(page, left, y, span, 30);
  text(page, "RENTAL CHARGES", left + 12, y + 19, 9, true, muted);
  text(page, "AMOUNT", right - 12, y + 19, 9, true, muted, true);
  y += 56;
  text(page, "Car rental", left + 12, y, 11, true);
  text(page, data.days + (data.days === 1 ? " day" : " days"), left + 140, y, 10, false, muted);
  text(page, formatSen(data.rental), right - 12, y, 11, true, ink, true);
  rule(page, y + 14);
  if (data.extras.length || data.extraCharge) {
    y += 39;
    text(page, "Extras", left + 12, y, 11, true);
    text(page, formatSen(data.extraCharge), right - 12, y, 11, true, ink, true);
    const rows = wrap(data.extras.join(", "), 213, 9.5);
    rows.forEach((s, i) => text(page, s, left + 140, y + 14 * i, 9.5, false, muted));
    y += Math.max(0, rows.length - 1) * 14;
    rule(page, y + 14);
  }
  y += 43;
  text(page, "Rental total", left + 12, y, 11, true);
  text(page, formatSen(summary.total), right - 12, y, 11, true, ink, true);
  text(page, "Paid towards rental", left + 12, y + 24, 10, false, muted);
  text(page, formatSen(summary.paid), right - 12, y + 24, 10, false, muted, true);
  y += 43;
  block(page, left, y, span, 61, ink);
  text(page, summary.credit ? "Rental credit" : "Rental balance due", left + 14, y + 36, 13, true, white);
  text(page, formatSen(summary.credit || summary.balance), right - 14, y + 38, 19, true, lime, true);

  y += 90;
  text(page, "Refundable security deposit", left, y, 12, true);
  text(page, "The security deposit is separate from your rental charges.", left, y + 17, 9.5, false, muted);
  y += 32;
  block(page, left, y, span, 58);
  const columns = [
    { x: left + 12, label: "Agreed deposit", amount: summary.deposit },
    { x: left + 188, label: "Currently held", amount: summary.held },
    { x: left + 364, label: summary.returnDue ? "Due back to you" : "Deposit due", amount: summary.returnDue || summary.depositDue },
  ];
  for (const column of columns) {
    text(page, column.label, column.x, y + 20, 9, false, muted);
    text(page, formatSen(column.amount), column.x, y + 41, 11, true);
  }
}

function receipt(pdf: PDFDocument, first: PDFPage, data: CustomerDocument, tools: TypeTools, start: number) {
  const { text } = tools;
  const { summary, status } = data.booking;
  let page = first;
  let y = start;
  block(page, left, y, span, 75, ink);
  text(page, "Net received", left + 14, y + 29, 13, true, white);
  text(page, formatSen(summary.paid + summary.held), right - 14, y + 31, 19, true, lime, true);
  text(page, "Rental paid  " + formatSen(summary.paid), left + 14, y + 56, 10, false, white);
  text(page, "Security held  " + formatSen(summary.held), right - 14, y + 56, 10, false, white, true);
  y += 100;
  text(page, status === "cancelled" ? "Booking cancelled" : "Rental total  " + formatSen(summary.total), left, y, 10, true);
  text(page, (summary.credit ? "Rental credit  " : "Rental balance  ") + formatSen(summary.credit || summary.balance),
    right, y, 10, true, ink, true);
  if (summary.returnDue) {
    y += 19;
    text(page, "Security deposit due back to you  " + formatSen(summary.returnDue), left, y, 10, true);
  }
  y += 25;
  const startTable = () => {
    block(page, left, y, span, 28);
    text(page, "DATE", left + 10, y + 18, 8.5, true, muted);
    text(page, "TRANSACTION", left + 102, y + 18, 8.5, true, muted);
    text(page, "METHOD", left + 248, y + 18, 8.5, true, muted);
    text(page, "AMOUNT", right - 10, y + 18, 8.5, true, muted, true);
    y += 49;
  };
  startTable();
  for (const entry of data.entries) {
    if (y > 740) {
      page = pdf.addPage([width, height]);
      header(page, data, tools);
      text(page, "Payment history continued", left, 168, 13, true);
      y = 184;
      startTable();
    }
    const returned = entry.kind === "release" || entry.kind === "refund";
    text(page, dayLabel(entry.paidOn), left + 10, y, 9.5);
    text(page, paymentKinds[entry.kind], left + 102, y, 10, true);
    text(page, entry.method, left + 248, y, 9.5);
    text(page, (returned ? "- " : "") + formatSen(entry.amount), right - 10, y, 10, true, ink, true);
    rule(page, y + 11);
    y += 30;
  }
}

export async function renderDocument(data: CustomerDocument) {
  const pdf = await PDFDocument.create();
  const title = data.type === "invoice" ? "Invoice" : "Payment receipt";
  pdf.setTitle(title + " · " + data.number);
  pdf.setAuthor("GM Car Rental");
  pdf.setCreator("GM Car Rental");
  const tools = await typography(pdf, [data.booking.name, data.booking.vehicleName]);
  const page = pdf.addPage([width, height]);
  header(page, data, tools);
  const start = tripInfo(page, data, tools);
  if (data.type === "invoice") invoice(page, data, tools, start);
  else receipt(pdf, page, data, tools, start);

  const pages = pdf.getPages();
  pages.forEach((sheet, i) => {
    rule(sheet, 766);
    tools.text(sheet, data.type === "invoice" ? "Please quote your booking reference when making a payment." :
      "This receipt includes all payments and returns recorded for this booking.", left, 786, 9.5, true);
    tools.text(sheet, "All amounts in Malaysian ringgit (MYR)  ·  All times in Sabah (UTC+8)", left, 805, 9, false, muted);
    tools.text(sheet, (i + 1) + " / " + pages.length, right, 805, 9.5, true, muted, true);
  });
  return pdf.save();
}
