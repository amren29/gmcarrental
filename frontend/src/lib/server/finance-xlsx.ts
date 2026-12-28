import { strToU8, zipSync } from "fflate";
import type { Breakdown, FinanceReport } from "../finance";
import { paymentKinds } from "../payments";

const declaration = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const spreadsheet = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const relationships = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const packageRels = "http://schemas.openxmlformats.org/package/2006/relationships";
const content = "application/vnd.openxmlformats-officedocument.spreadsheetml.";
const col = (index: number) => String.fromCharCode(65 + index);
const money = (sen: number) => ({ value: (sen / 100).toFixed(2), style: 4 });
// Dates before March 1900 fall outside Excel’s reliable date system.
const date = (iso: string) => iso < "1900-03-01" ? iso :
  { value: String(Date.parse(iso + "T00:00:00Z") / 86_400_000 + 25569), style: 5 };
type Value = string | number | ReturnType<typeof money>;
type Sheet = { name: string; title: string; note: string; widths: number[]; labels: string[]; rows: Value[][] };

// Excel stores all untrusted values as literal inline strings. Never interpolate
// customer text into formulas, links, sheet names or numeric cells.
function literal(input: string) {
  return input.replace(/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, "")
    .replace(/_x(?=[a-f\d]{4}_)/gi, "_x005F_x")
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function row(values: Value[], index: number, height = 22, style = 0) {
  const cells = values.map((v, i) => {
    const ref = col(i) + index;
    if (typeof v === "string") {
      return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${literal(v)}</t></is></c>`;
    }
    const cell = typeof v === "number" ? { value: v, style: 6 } : v;
    return `<c r="${ref}" s="${cell.style}" t="n"><v>${cell.value}</v></c>`;
  });
  return `<row r="${index}" ht="${height}" customHeight="1">${cells.join("")}</row>`;
}

function worksheet(sheet: Sheet) {
  const { title, note, labels, widths, rows } = sheet;
  const last = col(labels.length - 1);
  const cols = widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("");
  const data = rows.map((values, i) => {
    const lines = Math.max(1, ...values.map((v, j) =>
      typeof v === "string" ? Math.ceil(Array.from(v).length * 1.3 / (widths[j] - 2)) : 1));
    return row(values, i + 4, Math.min(400, 7 + lines * 15));
  }).join("");
  return `<worksheet xmlns="${spreadsheet}">
    <sheetPr><tabColor rgb="FF216349"/><pageSetUpPr fitToPage="1"/></sheetPr>
    <sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane ySplit="3" topLeftCell="A4" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
    <cols>${cols}</cols>
    <sheetData>${row(["GM Car Rental   /   " + title], 1, 32, 1)}${row([note], 2, 31, 2)}${row(labels, 3, 28, 3)}${data}</sheetData>
    ${rows.length && sheet.name !== "Overview" ? `<autoFilter ref="A3:${last}${rows.length + 3}"/>` : ""}
    <mergeCells count="2"><mergeCell ref="A1:${last}1"/><mergeCell ref="A2:${last}2"/></mergeCells>
    <printOptions horizontalCentered="1"/>
    <pageMargins left="0.35" right="0.35" top="0.45" bottom="0.45" header="0.2" footer="0.2"/>
    <pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>
  </worksheet>`;
}

function styles() {
  const fonts = ["102E26", "FFFFFF", "102E26"].map((color, i) =>
    `<font>${i ? "<b/>" : ""}<sz val="${i === 1 ? 15 : 10}"/><color rgb="FF${color}"/><name val="Calibri"/></font>`);
  const fills = ["102E26", "EAF3ED", "D3FA62"].map(color =>
    `<fill><patternFill patternType="solid"><fgColor rgb="FF${color}"/><bgColor indexed="64"/></patternFill></fill>`);
  const style = (font: number, fill: number, format = 0, align = "left") =>
    `<xf numFmtId="${format}" fontId="${font}" fillId="${fill}" borderId="${fill ? 0 : 1}" xfId="0"
       applyAlignment="1" applyFont="1" applyBorder="1" applyFill="1" applyNumberFormat="1">
       <alignment horizontal="${align}" vertical="center" wrapText="${format ? 0 : 1}" indent="1"/></xf>`;
  return `<styleSheet xmlns="${spreadsheet}">
    <numFmts count="2"><numFmt numFmtId="164" formatCode="&quot;RM &quot;#,##0.00;[Red]-&quot;RM &quot;#,##0.00"/>
      <numFmt numFmtId="165" formatCode="dd mmm yyyy"/></numFmts>
    <fonts count="3">${fonts.join("")}</fonts>
    <fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${fills.join("")}</fills>
    <borders count="2"><border/><border><bottom style="thin"><color rgb="FFE0E9E2"/></bottom></border></borders>
    <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
    <cellXfs count="7">${[style(0, 0), style(1, 2), style(0, 3), style(2, 4), style(0, 0, 164, "right"),
      style(0, 0, 165), style(0, 0, 1, "right")].join("")}</cellXfs>
    <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
  </styleSheet>`;
}

function sheets(report: FinanceReport): Sheet[] {
  const { from, to, today, totals: t } = report;
  const period = `${from} to ${to}  /  Payment dates in Sabah  /  RM`;
  const current = `All bookings as of ${today} in Sabah  /  Independent of the payment date filter`;
  const daily = report.group === "day";
  function group(name: string, label: string, data: Breakdown[]): Sheet {
    return {
      name, title: "Collections by " + label.toLowerCase(), note: period,
      labels: [label, "Entries", "Booking deposits", "Rental payments", "Rental refunds", "Net rental", "Security in", "Security out"],
      widths: [label === "Vehicle" ? 36 : 24, 14, 24, 24, 24, 24, 24, 24],
      rows: data.map(item => [name === "Daily" ? date(item.key) : item.key, item.count,
        money(item.advance), money(item.rental), money(item.refund), money(item.net), money(item.security), money(item.release)]),
    };
  }
  return [
    {
      name: "Overview", title: "Finance report", note: period,
      widths: [31, 26, 70], labels: ["Measure", "Value", "Scope"],
      rows: [
        ["Transactions", t.count, "All payment entries in the selected period"],
        ["Booking deposits", money(t.advance), "Advances towards rental charges"],
        ["Rental payments", money(t.rental), "Other rental collections"],
        ["Rental refunds", money(t.refund), "Money returned against rental payments"],
        ["Net rental", money(t.net), "Booking deposits plus rental payments less rental refunds"],
        ["Security received", money(t.security), "Refundable security deposits collected separately"],
        ["Security returned", money(t.release), "Security deposits returned in the period"],
        ["Current balances", date(today), "Across all bookings on the report date in Sabah"],
        ["Rental balance due", money(report.balanceDue), "Bookings with an outstanding balance  /  " + report.outstanding.length],
        ["Security held", money(report.securityHeld), "Refundable security held separately from rental payments"],
        ["Refunds due", money(report.refundsDue), "Rental credits and security due back to customers"],
      ],
    },
    group(daily ? "Daily" : "Monthly", daily ? "Day" : "Month", report.periods),
    group("Methods", "Payment method", report.methods),
    group("Vehicles", "Vehicle", report.vehicles),
    {
      name: "Transactions", title: "Payment transactions", note: period + "  /  Refunds and returns are negative.",
      labels: ["Payment date", "Booking", "Customer", "Vehicle", "Entry type", "Method", "Rental", "Security"],
      widths: [21, 24, 30, 33, 25, 21, 24, 24],
      rows: report.transactions.map(tx => {
        const security = tx.kind === "security" || tx.kind === "release";
        const amount = money(tx.kind === "refund" || tx.kind === "release" ? -tx.amount : tx.amount);
        return [date(tx.date), tx.reference, tx.customer, tx.vehicle, paymentKinds[tx.kind], tx.method,
          security ? "" : amount, security ? amount : ""];
      }),
    },
    {
      name: "Outstanding", title: "Rental balances due", note: current,
      labels: ["Pick-up date", "Booking", "Customer", "Vehicle", "Total", "Paid", "Balance due"],
      widths: [21, 24, 30, 33, 24, 24, 24],
      rows: report.outstanding.map(b => [date(b.pickupDate), b.reference, b.customer, b.vehicle,
        money(b.total), money(b.paid), money(b.balance)]),
    },
  ];
}

export async function financeXlsx(report: FinanceReport): Promise<Uint8Array> {
  const tabs = sheets(report);
  const files: Record<string, Uint8Array> = {};
  const add = (name: string, xml: string) => { files[name] = strToU8(declaration + xml); };
  const rel = (id: number, kind: string, target: string) =>
    `<Relationship Id="rId${id}" Type="${relationships}/${kind}" Target="${target}"/>`;
  const part = (name: string, kind: string) =>
    `<Override PartName="/xl/${name}.xml" ContentType="${content}${kind}+xml"/>`;
  const sheet = (i: number) => "worksheets/sheet" + (i + 1);
  add("[Content_Types].xml", `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
    <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
    <Default Extension="xml" ContentType="application/xml"/>
    ${part("workbook", "sheet.main")}${part("styles", "styles")}
    ${tabs.map((_, i) => part(sheet(i), "worksheet")).join("")}</Types>`);
  add("_rels/.rels", `<Relationships xmlns="${packageRels}">${rel(1, "officeDocument", "xl/workbook.xml")}</Relationships>`);
  add("xl/workbook.xml", `<workbook xmlns="${spreadsheet}" xmlns:r="${relationships}">
    <sheets>${tabs.map((tab, i) => `<sheet name="${tab.name}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`);
  add("xl/_rels/workbook.xml.rels", `<Relationships xmlns="${packageRels}">
    ${tabs.map((_, i) => rel(i + 1, "worksheet", sheet(i) + ".xml")).join("")}
    ${rel(tabs.length + 1, "styles", "styles.xml")}</Relationships>`);
  add("xl/styles.xml", styles());
  tabs.forEach((tab, i) => add("xl/" + sheet(i) + ".xml", worksheet(tab)));
  return zipSync(files, { level: 6 });
}
