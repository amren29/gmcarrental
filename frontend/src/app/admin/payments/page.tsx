import Link from "next/link";
import { ArrowLeft, ArrowRight, ArrowUpRight, Banknote, Clock3, ReceiptText, RefreshCw, Search, ShieldCheck } from "lucide-react";
import { dayLabel } from "@/lib/format-trip";
import { formatSen, type PaymentBooking } from "@/lib/payments";
import { database } from "@/lib/server/database";
import { listPayments, paymentFilters, readPayments, type PaymentFilter } from "@/lib/server/payments";
import { RequestError } from "@/lib/server/requests";
import { requireStaff } from "@/lib/server/staff";
import { StaffHeader } from "../bookings/staff-header";
import { PaymentDetail } from "./payment-detail";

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
    { title: "Rental paid", value: totals.paid, icon: Banknote, hint: "After rental refunds" },
    { title: "Rental balance", value: totals.balance, icon: Clock3, hint: "Still to collect" },
    { title: "Security held", value: totals.held, icon: ShieldCheck, hint: "Refundable deposits" },
    { title: "Refunds due", value: totals.refunds, icon: RefreshCw, hint: "Credit and deposits due back" },
  ];
  return (
    <section aria-label="Totals for all bookings" className="my-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
      {cards.map(({ title, value, icon: Icon, hint }, index) => (
        <div key={title} className={"min-w-0 rounded-2xl border p-4 sm:p-5 " +
            (index === 0 ? "border-[#102e26] bg-[#102e26] text-white" : "border-[#dce5df] bg-white")}>
          <h2 className="flex items-center justify-between gap-1 text-sm font-bold">
            {title}<Icon className={index === 0 ? "text-[#d3fa62]" : "text-[#52695f]"} size={18} aria-hidden="true" />
          </h2>
          <p className="mt-3 text-lg font-extrabold tracking-tight tabular-nums wrap-anywhere sm:text-2xl">{formatSen(value)}</p>
          <p className={"mt-1 text-xs " + (index === 0 ? "text-[#c8d7d0]" : "text-[#52695f]")}>{hint}</p>
        </div>
      ))}
    </section>
  );
}

function BookingRow({ booking }: { booking: PaymentBooking }) {
  const { name, vehicleName, trip, reference, summary, status } = booking;
  const { total, held, paid, balance, credit, returnDue, state } = summary;
  const badge = credit ? "bg-violet-100 text-violet-950" : balance ? "bg-amber-100 text-amber-950" :
    status === "cancelled" ? "bg-slate-100" : "bg-emerald-100 text-emerald-950";
  return (
    <li>
      <Link href={"/admin/payments?reference=" + encodeURIComponent(reference)} prefetch={false}
        className="group grid items-center gap-4 px-4 py-5 hover:bg-[#f6faef] sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.65fr)_auto]">
        <div className="min-w-0 wrap-anywhere">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-extrabold">{name}</h3>
            <span className={"rounded-full px-2.5 py-1 text-xs font-bold " + badge}>{state}</span>
          </div>
          <p className="mt-1 font-medium">{vehicleName} · {dayLabel(trip.pickupDate)}</p>
          <p className="mt-1 text-xs text-[#52695f]"><span className="font-mono">{reference}</span> · <span className="capitalize">{status}</span></p>
        </div>
        <dl className="grid min-w-0 grid-cols-2 gap-3 text-xs text-[#52695f] tabular-nums sm:grid-cols-4 [&_dd]:mt-1 [&_dd]:text-sm [&_dd]:font-extrabold [&_dd]:text-[#102e26] [&_dd]:wrap-anywhere">
          <div><dt>Rental total</dt><dd>{formatSen(total)}</dd></div>
          <div><dt>Rental paid</dt><dd>{formatSen(paid)}</dd></div>
          <div><dt>{credit ? "Rental credit" : "Balance due"}</dt><dd>{formatSen(credit || balance)}</dd></div>
          <div><dt>Security held</dt><dd>{formatSen(held)}</dd></div>
          {!!(returnDue || credit) && <div className="col-span-full font-bold text-violet-900">
            <dt className="inline">Refund due</dt>{" "}<dd className="inline">{formatSen(returnDue + credit)}</dd>
          </div>}
        </dl>
        <span className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-[#edf4ef] px-4 font-bold group-hover:bg-[#d3fa62]">
          Manage <ArrowUpRight size={16} aria-hidden="true" />
        </span>
      </Link>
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
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Payments</h1>
          <p className="mt-2 text-sm text-[#52695f]">Totals across all bookings. Choose a booking to record money received or returned.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canManageSetup && <Link href="/admin/payments/setup" prefetch={false} className="inline-flex min-h-11 items-center rounded-xl border border-[#bfd2c8] bg-white px-4 text-sm font-bold hover:bg-[#edf4ef]">Payment setup</Link>}
          <Link href="/admin/calendar/new" className="inline-flex min-h-11 items-center rounded-xl bg-[#d3fa62] px-5 text-sm font-bold hover:bg-[#c4ed48]">Add booking</Link>
        </div>
      </header>
      <PaymentTotals totals={result.totals} />
      <section className="overflow-hidden rounded-2xl border border-[#dce5df] bg-white text-sm">
        <h2 className="sr-only">Booking balances</h2>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#dce5df] p-4 sm:px-6">
          <nav aria-label="Filter balances" className="flex flex-wrap items-center gap-1">
            {paymentFilters.map(item => <Link key={item} href={url(item, search)} prefetch={false}
              aria-current={item === filter ? "page" : undefined}
              className={"inline-flex min-h-10 items-center rounded-full px-3 font-bold " + (item === filter ? "bg-[#102e26] text-white" : "hover:bg-[#edf4ef]")}>
              {labels[item]}
            </Link>)}
          </nav>
          <form role="search" action="/admin/payments" className="flex w-full items-center gap-2 sm:w-auto">
            <input type="hidden" name="filter" value={filter} />
            <input type="search" key={search} name="q" defaultValue={search} placeholder="Name, car or reference" maxLength={100}
              aria-label="Find a booking" className="h-11 min-w-0 flex-1 rounded-xl border border-[#becdc6] px-3 text-base" />
            <button aria-label="Search payments" className="grid size-11 shrink-0 place-items-center rounded-xl bg-[#102e26] text-white"><Search size={17} /></button>
            {search && <Link href={url(filter, "")} className="underline">Clear</Link>}
          </form>
        </div>
        {result.items.length ? <ul className="divide-y divide-[#dce5df]">
          {result.items.map(item => <BookingRow key={item.reference} booking={item} />)}
        </ul> : <div className="px-5 py-14 text-center">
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

async function Detail({ reference }: { reference: string }) {
  let initial: Awaited<ReturnType<typeof readPayments>>;
  try {
    initial = await readPayments(await database(), reference);
  } catch (error) {
    return <LoadError message={error instanceof RequestError ? error.message : undefined} />;
  }
  return <PaymentDetail initial={initial} />;
}

export default async function PaymentsPage({ searchParams }: { searchParams: Promise<Query> }) {
  const user = await requireStaff();
  const params = await searchParams;
  return (
    <div className="min-h-dvh bg-[#f4f7f5] text-[#102e26]">
      <StaffHeader active="payments" />
      <main className="mx-auto max-w-6xl px-4 py-7 sm:px-8 sm:py-10">
        {typeof params.reference === "string" ? <Detail reference={params.reference} /> :
          <Overview params={params} canManageSetup={user.role === "admin"} />}
      </main>
    </div>
  );
}
