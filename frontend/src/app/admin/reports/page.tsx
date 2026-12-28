import Link from "next/link";
import { CalendarDays, Download, FileSpreadsheet, RefreshCw } from "lucide-react";
import { dayLabel } from "@/lib/format-trip";
import type { FinanceRange, FinanceReport } from "@/lib/finance";
import { requireAdmin } from "@/lib/server/staff";
import { database } from "@/lib/server/database";
import { getFinanceReport, parseFinanceRange } from "@/lib/server/finance";
import { RequestError } from "@/lib/server/requests";
import { StaffHeader } from "../bookings/staff-header";
import { ReportView } from "./report-view";
import "./finance.css";

export const metadata = { title: "Finance & reports", robots: { index: false, follow: false } };
type Query = Record<string, string | string[] | undefined>;

function filters({ from, to, group }: FinanceRange) {
  return new URLSearchParams({ from, to, group }).toString();
}

function ReportControls({ report }: { report: FinanceReport }) {
  const { from, to, group, today } = report;
  const start = today.slice(0, 8) + "01";
  const previousEnd = new Date(Date.parse(start) - 86400000).toISOString().slice(0, 10);
  const presets: [string, FinanceRange][] = [
    ["Today", { from: today, to: today, group: "day" }],
    ["This month", { from: start, to: today, group: "day" }],
    ["Last month", { from: previousEnd.slice(0, 8) + "01", to: previousEnd, group: "day" }],
    ["This year", { from: today.slice(0, 4) + "-01-01", to: today, group: "month" }],
  ];
  const current = filters(report);
  return <>
    <div className="fr-heading">
      <div>
        <h1>Finance &amp; reports</h1>
        <p>Payment dates in Sabah · {dayLabel(from)}{from !== to && " – " + dayLabel(to)}</p>
      </div>
      <div className="fr-tools">
        <a href={"/admin/reports?" + current} aria-label="Refresh report" title="Refresh report"><RefreshCw size={16} /></a>
        <a href={"/admin/reports/export?format=xlsx&" + current} download><FileSpreadsheet size={17} /> Excel</a>
        <a href={"/admin/reports/export?format=pdf&" + current} download><Download size={17} /> Export PDF</a>
      </div>
    </div>
    <div className="fr-ranges">
      <nav aria-label="Quick date ranges">
        {presets.map(([label, range]) =>
          <Link key={label} href={"/admin/reports?" + filters(range)} prefetch={false}
            aria-current={current === filters(range) ? "page" : undefined}>{label}</Link>)}
      </nav>
      <form action="/admin/reports" method="get" key={current} aria-label="Report dates">
        <label><span>From</span><input required type="date" name="from" defaultValue={from} max={today} /></label>
        <label><span>To</span><input required type="date" name="to" defaultValue={to} max={today} /></label>
        <label><span className="sr-only">Group by</span>
          <select name="group" defaultValue={group}>
            <option value="day">Daily</option><option value="month">Monthly</option>
          </select>
        </label>
        <button type="submit"><CalendarDays size={15} /> Apply</button>
      </form>
    </div>
  </>;
}

export default async function ReportsPage({ searchParams }: { searchParams: Promise<Query> }) {
  await requireAdmin();
  const params = await searchParams;
  const now = new Date();
  let report: FinanceReport | undefined;
  let error: string | undefined;
  try {
    const range = parseFinanceRange(params, now);
    report = await getFinanceReport(await database(), range, now);
  } catch (cause) {
    error = cause instanceof RequestError ? cause.message : "Couldn’t load your financial records. Refresh to try again.";
  }
  return (
    <div className="staff-workspace">
      <StaffHeader active="reports" />
      <main className="finance">
        {report ? <>
          <ReportControls report={report} />
          <ReportView key={filters(report)} report={report} />
        </> : <>
          <h1>Finance &amp; reports</h1>
          <div className="fr-error" role="alert">{error} <Link href="/admin/reports" prefetch={false}>Open this month</Link></div>
        </>}
      </main>
    </div>
  );
}
