"use client";

import Link from "next/link";
import { useState } from "react";
import {
  ArrowDownLeft, ArrowRight, ArrowUpRight, Banknote, ChartColumn, ChevronLeft, ChevronRight,
  RotateCcw, Search, ShieldCheck, Wallet,
} from "lucide-react";
import type { Breakdown, FinanceReport, FinanceTransaction, OpenBalance } from "@/lib/finance";
import { dayLabel } from "@/lib/format-trip";
import { formatSen, paymentKinds } from "@/lib/payments";
import { BalanceReminder } from "../payments/balance-reminder";

type View = "transactions" | "periods" | "methods" | "vehicles" | "outstanding";
const periodLabel = (key: string) => key.length === 7
  ? new Date(key + "-01T00:00:00Z").toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" })
  : dayLabel(key);
const signed = (value: number) => (value < 0 ? "−" : "") + formatSen(Math.abs(value));
const label = (sen: number) => (sen / 100).toLocaleString("en-MY", { notation: "compact", maximumFractionDigits: 2 });

function Metrics({ report }: { report: FinanceReport }) {
  const { totals: t } = report;
  const metrics = [
    { title: "Net rental collections", value: t.net, icon: Wallet, hint: "Rental received less refunds" },
    { title: "Rental received", value: t.advance + t.rental, icon: ArrowDownLeft, hint: formatSen(t.advance) + " in booking deposits" },
    { title: "Rental refunds", value: t.refund, icon: RotateCcw, hint: "Returned to customers" },
    { title: "Security received", value: t.security, icon: ShieldCheck, hint: formatSen(t.release) + " returned separately" },
  ];
  return <section className="fr-metrics" aria-label="Collections in the selected period">
    {metrics.map(({ title, value, icon: Icon, hint }) => <article key={title}>
      <h2><Icon size={17} aria-hidden="true" /> {title}</h2>
      <strong>{signed(value)}</strong>
      <p>{hint}</p>
    </article>)}
  </section>;
}

function Trend({ report }: { report: FinanceReport }) {
  const { periods, group } = report;
  const [selected, setSelected] = useState<number | null>(null);
  // Keep every date in the details. Combine adjacent days for long chart ranges.
  const bin = periods.length > 124 ? 14 : periods.length > 45 ? 7 : 1;
  const bars = [];
  for (let i = 0; i < periods.length; i += bin) {
    const slice = periods.slice(i, i + bin);
    const first = slice[0].key;
    const last = slice[slice.length - 1].key;
    bars.push({
      title: periodLabel(first) + (first !== last ? " – " + periodLabel(last) : ""),
      value: slice.reduce((sum, row) => sum + row.net, 0),
    });
  }
  const peak = Math.max(0, ...bars.map(b => b.value));
  const low = Math.min(0, ...bars.map(b => b.value));
  const scale = Math.max(1, (peak - low) / 4);
  const base = Math.pow(10, Math.floor(Math.log10(scale)));
  const step = base * ([1, 2, 2.5, 5, 10].find(n => n * base >= scale) ?? 10);
  const top = Math.ceil(peak / step);
  const bottom = Math.floor(low / step);
  const span = top - bottom || 1;
  const baseline = -bottom / span * 100;
  const point = selected !== null ? bars[selected] : null;
  const ticks = Array.from({ length: span + 1 }, (_, i) => (bottom + i) * step);
  const hasActivity = periods.some(p => p.rental || p.advance || p.refund);
  return <article className="fr-panel fr-trend">
    <div className="fr-panel-title">
      <h2>Rental collections</h2>
      <span>{bin > 1 ? bin + "-day groups" : group === "month" ? "Monthly" : "Daily"} · RM</span>
    </div>
    {hasActivity ? <>
      <div className="fr-chart-note">
        {point ? <><span>{point.title}</span> <b>{signed(point.value)}</b></>
          : <><i />Net collections <i className="negative" />Net refunds</>}
      </div>
      <div className="fr-plot">
        {ticks.map((value, i) => <div className="fr-gridline" data-zero={value === 0} key={i} style={{ bottom: i / span * 100 + "%" }}>
          <span>{label(value)}</span>
        </div>)}
        <div className="fr-bars" onMouseLeave={() => setSelected(null)}>
          {bars.map((bar, index) => <button type="button" key={bar.title}
            aria-label={bar.title + " · " + signed(bar.value)}
            onFocus={() => setSelected(index)} onMouseEnter={() => setSelected(index)}
            onClick={() => setSelected(index)} onBlur={() => setSelected(null)}
            data-selected={selected === index}>
            <i className={bar.value < 0 ? "negative" : ""} style={{
              bottom: (baseline + Math.min(0, bar.value) / step / span * 100) + "%",
              height: Math.abs(bar.value) / step / span * 100 + "%",
            }} />
          </button>)}
        </div>
      </div>
      <div className="fr-axis"><span>{periodLabel(periods[0].key)}</span>
        {periods.length > 1 && <span>{periodLabel(periods[periods.length - 1].key)}</span>}
      </div>
    </> : <div className="fr-empty"><ChartColumn size={24} />No rental payments or refunds in this period.</div>}
  </article>;
}

function Methods({ report }: { report: FinanceReport }) {
  const max = Math.max(1, ...report.methods.map(m => Math.abs(m.net)));
  return <article className="fr-panel fr-methods">
    <div className="fr-panel-title"><h2>Payment methods</h2><span>Net rental</span></div>
    {report.methods.length ? <ul>
      {report.methods.map(m => <li key={m.key}>
        <div><span>{m.key}</span><strong>{signed(m.net)}</strong></div>
        <div className="fr-meter"><i className={m.net < 0 ? "negative" : ""} style={{ width: Math.abs(m.net) / max * 100 + "%" }} /></div>
      </li>)}
    </ul> : <div className="fr-empty"><Banknote size={24} />No transactions in this period.</div>}
  </article>;
}

function Account({ entry }: { entry: OpenBalance | FinanceTransaction }) {
  return <Link className="fr-account" href={"/admin/payments?reference=" + encodeURIComponent(entry.reference)} prefetch={false}>
    <strong>{entry.customer} <ArrowUpRight size={13} /></strong><small>{entry.reference}</small>
  </Link>;
}
function Transaction({ row }: { row: FinanceTransaction }) {
  const outgoing = row.kind === "refund" || row.kind === "release";
  return <tr>
    <td data-label="Payment date">{dayLabel(row.date)}</td><td data-label="Booking"><Account entry={row} /></td>
    <td data-label="Vehicle">{row.vehicle}</td><td data-label="Type"><span className={"fr-kind " + row.kind}>{paymentKinds[row.kind]}</span></td>
    <td data-label="Method">{row.method}</td>
    <td className={outgoing ? "fr-out" : "fr-in"} data-label="Amount">{signed(outgoing ? -row.amount : row.amount)}</td>
  </tr>;
}

function Balance({ row }: { row: OpenBalance }) {
  return <tr>
    <td data-label="Booking"><Account entry={row} /></td><td data-label="Vehicle">{row.vehicle}</td>
    <td data-label="Pick-up">{dayLabel(row.pickupDate)}</td>
    <td data-label="Total">{formatSen(row.total)}</td><td data-label="Paid">{formatSen(row.paid)}</td>
    <td data-label="Balance" className="fr-due">{formatSen(row.balance)}</td>
    <td data-label="WhatsApp"><BalanceReminder reference={row.reference} compact /></td>
  </tr>;
}

const sumLabels = ["Entries", "Booking deposits", "Rental payments", "Refunds", "Net rental", "Security in", "Security out"];
function Summary({ row, period }: { row: Breakdown; period: boolean }) {
  const cells = [row.count, formatSen(row.advance), formatSen(row.rental), formatSen(row.refund),
    signed(row.net), formatSen(row.security), formatSen(row.release)];
  return <tr>
    <td data-label={period ? "Period" : "Group"}><strong>{period ? periodLabel(row.key) : row.key}</strong></td>
    {cells.map((cell, i) => <td key={i} className={i === 4 ? row.net < 0 ? "fr-out" : "fr-in" : ""} data-label={sumLabels[i]}>{cell}</td>)}
  </tr>;
}

function Details({ report }: { report: FinanceReport }) {
  const [view, setView] = useState<View>("transactions");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const titles = {
    transactions: "Transactions", periods: report.group === "day" ? "Daily totals" : "Monthly totals",
    methods: "By method", vehicles: "By vehicle", outstanding: "Balance due",
  };
  const rows = view === "periods" ? [...report.periods].reverse() : report[view];
  const query = search.trim().toLowerCase();
  const filtered = rows.filter(row => !query || ("key" in row ? (view === "periods" ? periodLabel(row.key) : row.key)
    : row.customer + " " + row.vehicle + " " + row.reference + ("kind" in row ? " " + row.method + " " + paymentKinds[row.kind] : ""))
    .toLowerCase().includes(query));
  const size = 15;
  const totalPages = Math.max(1, Math.ceil(filtered.length / size));
  const current = Math.min(page, totalPages - 1);
  const headings = view === "transactions" ? ["Payment date", "Customer", "Vehicle", "Type", "Method", "Amount"]
    : view === "outstanding" ? ["Customer", "Vehicle", "Pick-up", "Total", "Paid", "Balance", "Remind"]
    : [view === "periods" ? "Period" : view === "vehicles" ? "Vehicle" : "Method", ...sumLabels];
  return <section className="fr-panel fr-details" aria-label="Report details">
    <div className="fr-switch">
      <div role="group" aria-label="View breakdown">
        {(Object.keys(titles) as View[]).map(tab => (
          <button type="button" key={tab} aria-pressed={tab === view}
            onClick={() => { setView(tab); setPage(0); setSearch(""); }}>{titles[tab]}</button>
        ))}
      </div>
      <label><Search size={16} /><input type="search" placeholder="Search report" aria-label="Search report"
        value={search} onChange={event => { setPage(0); setSearch(event.target.value); }} /></label>
    </div>
    {view === "outstanding" && <p className="fr-caption">Current balances across all dates. Use the message icon to preview a reminder.</p>}
    {filtered.length ? <>
      <table className={"fr-table fr-" + view}>
        <thead><tr>{headings.map(title => <th scope="col" key={title}>{title}</th>)}</tr></thead>
        <tbody>
          {filtered.slice(current * size, (current + 1) * size).map((row, i) =>
            "kind" in row ? <Transaction key={i} row={row} /> :
              "reference" in row ? <Balance key={row.reference} row={row} /> :
                <Summary key={row.key} period={view === "periods"} row={row} />)}
        </tbody>
      </table>
      <div className="fr-page"><span>{current * size + 1}–{Math.min((current + 1) * size, filtered.length)} of {filtered.length}</span>
        {totalPages > 1 && <div>
          <button type="button" disabled={!current} onClick={() => setPage(current - 1)}><ChevronLeft size={15} /> Previous</button>
          <button type="button" disabled={current + 1 === totalPages} onClick={() => setPage(current + 1)}>Next <ChevronRight size={15} /></button>
        </div>}
      </div>
    </> : <div className="fr-empty">{query ? "No matches. Try a different search." : view === "outstanding"
      ? "No rental balances due." : "No transactions recorded for these dates."}</div>}
  </section>;
}

export function ReportView({ report }: { report: FinanceReport }) {
  return <>
    <Metrics report={report} />
    <div className="fr-charts"><Trend report={report} /><Methods report={report} /></div>
    <section className="fr-current" aria-label="Current balances">
      <h2>Current balances <small>Across all dates</small></h2>
      {[["outstanding", "Balance due", report.balanceDue], ["held", "Security held", report.securityHeld],
        ["refunds", "Refunds due", report.refundsDue]].map(([filter, name, value]) =>
          <Link key={filter} href={"/admin/payments?filter=" + filter} prefetch={false}>
            <span>{name}</span><strong>{formatSen(Number(value))}</strong><ArrowRight size={15} />
          </Link>)}
    </section>
    <Details report={report} />
    <p className="fr-note">Exports include the full period and current balances. Search filters the table only. Refundable security is excluded from net rental collections.</p>
  </>;
}
