import Link from "next/link";
import { ArrowLeft, ArrowRight, Banknote, ChevronRight, Clock3, Plus, ReceiptText, RefreshCw, Search, ShieldCheck } from "lucide-react";
import { dayLabel } from "@/lib/format-trip";
import { formatSen } from "@/lib/payments";
import { database } from "@/lib/server/database";
import { listPayments, paymentFilters, readPayments, type PaymentFilter } from "@/lib/server/payments";
import { RequestError } from "@/lib/server/requests";
import { requireStaff } from "@/lib/server/staff";
import { StaffHeader } from "../bookings/staff-header";
import { BalanceReminder } from "./balance-reminder";
import { PaymentDetail } from "./payment-detail";
import "./payment-list.css";

export const metadata = { title: "Payments", robots: { index: false, follow: false } };
type Query = Record<string, string | string[] | undefined>;
type Result = Awaited<ReturnType<typeof listPayments>>;
const labels = { all: "All", outstanding: "Balance due", paid: "Paid", held: "Security held", refunds: "Refunds due" };

function url(filter: PaymentFilter, q: string, page = 1) {
  const params = new URLSearchParams();
  if (filter !== "all") params.set("filter", filter);
  if (q) params.set("q", q);
  if (page > 1) params.set("page", String(page));
  return "/admin/payments" + (params.size ? "?" + params : "");
}

function PaymentTotals({ totals }: { totals: Result["totals"] }) {
  const cards = [
    { title: "Rental paid", value: totals.paid, icon: Banknote, hint: "Across all bookings" },
    { title: "Rental balance", value: totals.balance, icon: Clock3, hint: "Outstanding rent" },
    { title: "Security held", value: totals.held, icon: ShieldCheck, hint: "Refundable deposits" },
    { title: "Refunds due", value: totals.refunds, icon: RefreshCw, hint: "Rental credit and security" },
  ];
  return (
    <section aria-label="Totals for all bookings" className="pay-totals">
      {cards.map(({ title, value, icon: Icon, hint }, index) => (
        <div key={title} className={"min-w-0 rounded-2xl border " +
            (index === 0 ? "border-[#102e26] bg-[#102e26] text-white" : "border-[#dce5df] bg-white")}>
          <h2 className="flex items-center justify-between gap-1 text-[13px] font-bold">
            {title}<Icon className={index === 0 ? "text-[#d3fa62]" : "text-[#52695f]"} size={18} aria-hidden="true" />
          </h2>
          <p className="mt-1 text-base font-extrabold tracking-tight tabular-nums wrap-anywhere sm:text-xl">{formatSen(value)}</p>
          <p className={"mt-1 text-xs " + (index === 0 ? "text-[#c8d7d0]" : "text-[#52695f]")}>{hint}</p>
        </div>
      ))}
    </section>
  );
}

const columns = [
  ["total", "Rental total"],
  ["bookingDeposit", "Booking deposit"],
  ["paid", "Amount paid"],
  ["balance", "Balance due"],
  ["held", "Security held"],
] as const;

function PaymentColumns() {
  return (
    <div className="pay-grid pay-columns" aria-hidden="true">
      <span className="pay-customer">Customer / Reference</span>
      <span className="pay-car">Vehicle</span>
      {columns.map(([field, label]) => (
        <span className={"pay-money pay-" + field} key={field}>{label}</span>
      ))}
      <span className="pay-state">Payment</span>
    </div>
  );
}

function BookingRow({ booking }: { booking: Result["items"][number] }) {
  const { name, vehicleName, trip, reference, summary, status, bookingDeposit } = booking;
  const { total, held, paid, balance, credit, returnDue, state, deposit } = summary;
  const refund = credit + returnDue;
  const amounts = { total, bookingDeposit, paid, balance, held };
  const badge = credit ? "bg-violet-100 text-violet-950" : balance ? "bg-amber-100 text-amber-950" :
    status === "cancelled" ? "bg-slate-100 text-slate-700" : "bg-emerald-100 text-emerald-950";
  return (
    <li>
      <Link href={"/admin/payments?reference=" + encodeURIComponent(reference)} prefetch={false}
        className="pay-grid pay-row">
        <span className="pay-customer">
          <strong title={name}>{name}</strong>
          <small>{reference}</small>
        </span>
        <span className="pay-car">
          <strong title={vehicleName}>{vehicleName}</strong>
          <small><span className="sr-only">Pick-up </span>{dayLabel(trip.pickupDate)}</small>
        </span>
        {columns.map(([field, label]) => (
          <span key={field} className={"pay-money pay-" + field}
            title={field === "bookingDeposit" ? "Booking deposits received before refunds" : undefined}>
            <span className="pay-label">{label}</span>
            <strong data-amount={field} className={field === "balance" && balance ? "pay-due" : undefined}>
              {formatSen(amounts[field])}
            </strong>
            {field === "held" && deposit > 0 && status !== "returned" && (
              <small>of {formatSen(deposit)}</small>
            )}
            {field === "balance" && refund > 0 && (
              <small className="pay-refund">Refund due <span>{formatSen(refund)}</span></small>
            )}
          </span>
        ))}
        <span className="pay-state">
          <span className={"pay-badge " + badge}>{state}</span>
          {state !== "Cancelled" && <small className="capitalize">{status}</small>}
        </span>
        <span className="pay-open"><span className="sr-only">Manage payments</span><ChevronRight size={16} aria-hidden="true" /></span>
      </Link>
      {balance > 0 && <BalanceReminder reference={reference} compact />}
    </li>
  );
}

async function Overview({ params, canManageSetup }: { params: Query; canManageSetup: boolean }) {
  const filter = paymentFilters.find(item => item === params.filter) ?? "all";
  const page = typeof params.page === "string" && /^[1-9]\d{0,5}$/.test(params.page) ? Number(params.page) : 1;
  const search = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  let result: Result;
  try {
    result = await listPayments(await database(), filter, search, page);
  } catch {
    return <LoadError />;
  }
  const filtered = search || filter !== "all" || page > 1;
  return (
    <>
      <div className="pay-title">
        <div>
          <h1>Payments</h1>
          <p>Amount paid includes booking deposits, less rental refunds. Security deposits are separate.</p>
        </div>
        <div className="pay-actions">
          {canManageSetup && <Link href="/admin/reports" prefetch={false}>Finance &amp; reports</Link>}
          {canManageSetup && <Link href="/admin/payments/setup" prefetch={false}>Payment setup</Link>}
          <Link href="/admin/calendar/new"><Plus size={17} aria-hidden="true" /> Add booking</Link>
        </div>
      </div>
      <PaymentTotals totals={result.totals} />
      <div className="staff-list-tools">
        <nav aria-label="Filter balances">
          {paymentFilters.map(item => <Link key={item} href={url(item, search)} prefetch={false}
            aria-current={item === filter ? "page" : undefined}>
            {labels[item]}
          </Link>)}
        </nav>
        <form role="search" action="/admin/payments">
          <input type="hidden" name="filter" value={filter} />
          <div>
            <input type="search" key={search} name="q" defaultValue={search} placeholder="Name, car or reference"
              maxLength={100} aria-label="Find a booking" autoComplete="off" />
            <button aria-label="Search payments"><Search size={17} aria-hidden="true" /></button>
          </div>
          {search && <Link href={url(filter, "")}>Clear</Link>}
        </form>
      </div>
      <section className="pay-list" aria-label="Booking balances">
        {result.items.length ? <>
          <PaymentColumns />
          <ul>{result.items.map(item => <BookingRow key={item.reference} booking={item} />)}</ul>
        </> : <div className="px-5 py-14 text-center">
          <ReceiptText size={30} className="mx-auto mb-3 text-[#52695f]" aria-hidden="true" />
          <p className="text-base font-bold">{filtered ? "No matching bookings" : "No confirmed bookings yet"}</p>
          <p className="mt-2 text-[#52695f]">{filtered ? "Try a different search or filter." : "Confirm a rental request or add a booking to start tracking payments."}</p>
          <Link href={filtered ? "/admin/payments" : "/admin/bookings"} className="mt-3 inline-block py-2 font-bold underline">
            {filtered ? "Show all bookings" : "View rental requests"}
          </Link>
        </div>}
      </section>
      {(page > 1 || result.hasMore) && <nav aria-label="Pages" className="mt-4 flex items-center justify-between text-sm font-bold">
        {page > 1 ? <Link className="flex items-center gap-2 py-3" href={url(filter, search, page - 1)}><ArrowLeft size={16} /> Previous</Link> : <span />}
        Page {page}
        {result.hasMore ? <Link className="flex items-center gap-2 py-3" href={url(filter, search, page + 1)}>Next <ArrowRight size={16} /></Link> : <span />}
      </nav>}
    </>
  );
}

function LoadError({ message }: { message?: string }) {
  return (
    <div role="alert" className="rounded-xl bg-amber-50 p-5 text-sm text-amber-950">
      <p>{message ?? "Couldn’t load payments. Refresh this page before recording anything."}</p>
      <Link className="mt-3 inline-block font-bold underline" href="/admin/payments">All payments</Link>
    </div>
  );
}

async function Detail({ reference, canCorrect }: { reference: string; canCorrect: boolean }) {
  let initial: Awaited<ReturnType<typeof readPayments>>;
  try {
    initial = await readPayments(await database(), reference);
  } catch (error) {
    return <LoadError message={error instanceof RequestError ? error.message : undefined} />;
  }
  return <PaymentDetail initial={initial} canCorrect={canCorrect} />;
}

export default async function PaymentsPage({ searchParams }: { searchParams: Promise<Query> }) {
  const user = await requireStaff();
  const params = await searchParams;
  return (
    <div className="staff-workspace">
      <StaffHeader active="payments" />
      <main className="mx-auto max-w-6xl px-4 py-7 sm:px-8 sm:py-10">
        {typeof params.reference === "string"
          ? <Detail reference={params.reference} canCorrect={user.role === "admin" && user.id === "superadmin"} />
          : <Overview params={params} canManageSetup={user.role === "admin"} />}
      </main>
    </div>
  );
}
