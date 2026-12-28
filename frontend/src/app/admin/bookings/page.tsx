import Link from "next/link";
import { z } from "zod";
import { ArrowLeft, ArrowRight, CalendarDays, Check, Inbox, Mail, MessageCircle, Phone, Plus, RefreshCw, Search } from "lucide-react";
import { reviewTripChange, updateStatus } from "@/lib/server/actions";
import { listRequests, referenceSchema, type StaffRequest } from "@/lib/server/requests";
import type { PaymentSummary } from "@/lib/payments";
import { requireStaff } from "@/lib/server/staff";
import { canShareChange, whatsAppNumber } from "@/lib/whatsapp";
import { formatCurrency } from "@/lib/utils";
import { BookingFields, HandoverForm, HandoverHistory, localTime } from "./handover";
import { StaffHeader } from "./staff-header";
import { SendWhatsApp } from "./copy-booking";
import { BookingBalance } from "./booking-balance";

export const metadata = {
  title: "Rental requests",
  robots: { index: false, follow: false },
};

const filters = ["all", "pending", "confirmed", "changes", "active", "returned", "declined", "cancelled"] as const;
type Filter = typeof filters[number];

const statusStyle = {
  pending: "bg-amber-100 text-amber-900",
  confirmed: "bg-emerald-100 text-emerald-900",
  active: "bg-sky-100 text-sky-900",
  returned: "bg-[#e4eee5] text-[#204437]",
  declined: "bg-rose-100 text-rose-900",
  cancelled: "bg-slate-100 text-slate-700",
};

const notices = new Map([
  ["updated", "Status updated. Please contact the customer to let them know."],
  ["change-conflict", "The car, availability, rates or location settings may have changed. Review the current booking. If needed, decline the changes and ask the customer to submit a new change request."],
  ["pickup", "Pick-up recorded. The car is now out on rental."],
  ["return", "Return recorded. The car is checked in."],
  ["conflict", "This car is unavailable. Check other bookings, active rentals and fleet blocks."],
  ["invalid", "Check the odometer, fuel level and notes. Early pick-up requires confirmation."],
  ["stale", "The request changed or the pick-up time has passed. Review the latest details."],
  ["offline", "We couldn’t verify the change. Refresh the inbox to check the current status."],
]);

function inboxUrl(filter: Filter, page = 1, reference = "") {
  const query = new URLSearchParams({ status: filter, page: String(page) });
  if (reference) query.set("reference", reference);
  return `/admin/bookings?${query}`;
}

function TripStop({ label, location, date, time }: {
  label: string; location: string; date: string; time: string;
}) {
  const timestamp = `${date}T${time}:00+08:00`;
  return (
    <div>
      <dt className="text-xs font-medium text-[#60708a]">{label}</dt>
      <dd>
        <time dateTime={timestamp} className="block font-semibold">{localTime.format(new Date(timestamp))}</time>
        <span className="text-[#60708a]">{location}</span>
      </dd>
    </div>
  );
}

function Charges({ quote, title, agreed }: { quote: StaffRequest["quote"]; title: string; agreed?: boolean }) {
  return (
    <dl className="space-y-1 tabular-nums">
      <div className="flex justify-between gap-3 text-base font-bold"><dt>{title}</dt><dd>{formatCurrency(quote.total)}</dd></div>
      <div className="flex justify-between gap-3"><dt>{agreed ? "Agreed rental" : "Rental"}</dt><dd>{formatCurrency(quote.rental)}</dd></div>
      {!!quote.extras && <div className="flex justify-between gap-3"><dt>Extras</dt><dd>{formatCurrency(quote.extras)}</dd></div>}
      {!!quote.pickupFee && <div className="flex justify-between gap-3"><dt>Pickup fee</dt><dd>{formatCurrency(quote.pickupFee)}</dd></div>}
      {!!quote.returnFee && <div className="flex justify-between gap-3"><dt>Return fee</dt><dd>{formatCurrency(quote.returnFee)}</dd></div>}
      {!!quote.outsideFee && <div className="flex justify-between gap-3"><dt>Outside Sandakan</dt><dd>{formatCurrency(quote.outsideFee)}</dd></div>}
      <div className="flex justify-between gap-3 border-t border-[#e4eaf2] pt-1 text-[#60708a]"><dt>Separate deposit</dt><dd>{formatCurrency(quote.deposit)}</dd></div>
    </dl>
  );
}

function ChangeUpdate({ item, now, banner = false }: { item: StaffRequest; now: Date; banner?: boolean }) {
  const { reference, changeDecisionId, changeOutcome } = item;
  if (!changeDecisionId || (changeOutcome !== "approved" && changeOutcome !== "declined")) return null;
  const share = canShareChange(item, now.getTime());
  if (!banner && !share) return null;
  const number = whatsAppNumber(item.phone);
  const approved = changeOutcome === "approved";
  return (
    <div id={banner ? "booking-update" : undefined} role={banner ? "status" : undefined}
      className={"flex scroll-mt-6 flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950 " +
        (banner ? "mb-4" : "mt-4")}>
      <div className="min-w-0 flex-1 basis-64 wrap-anywhere">
        <p className="font-extrabold">{approved ? "Changes approved" : "Changes declined. The original booking remains confirmed."}</p>
        {banner && <p className="mt-1">
          <Link href={inboxUrl("all", 1, reference)} className="font-mono font-bold underline underline-offset-2">{reference}</Link>
          {" · "}{item.name} · {item.vehicleName} · {formatCurrency(item.quote.total)}
        </p>}
        <p className="mt-1 text-xs leading-relaxed">
          {!share ? "Check the booking status before contacting the customer." : !number
            ? "Check the customer’s mobile number and country code before using WhatsApp."
            : "Review the message to +" + number + " in WhatsApp, then tap Send."}
        </p>
      </div>
      {share && number && (
        <a href={"/admin/bookings/whatsapp?" + new URLSearchParams({ reference, change: changeDecisionId })}
          target="_blank" rel="noopener noreferrer"
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#145436] px-4 font-extrabold text-white hover:bg-[#103f2a] sm:w-auto">
          <MessageCircle size={17} aria-hidden="true" /> Send update via WhatsApp
        </a>
      )}
    </div>
  );
}

function RequestCard({ item, filter, page, reference, now, showingUpdate }: {
  showingUpdate: boolean;
  item: StaffRequest & { payment: PaymentSummary | null }; filter: Filter; page: number; reference: string; now: Date;
}) {
  const { trip, quote, status } = item;
  const context = { reference: item.reference, referenceFilter: reference, filter, page };
  const beforePickup = now < new Date(`${trip.pickupDate}T${trip.pickupTime}:00+08:00`);
  const pastReturn = now >= new Date(`${trip.returnDate}T${trip.returnTime}:00+08:00`);
  const proposal = status === "confirmed" ? item.proposedTrip : undefined;
  const canApprove = proposal && beforePickup &&
    now < new Date(`${proposal.trip.pickupDate}T${proposal.trip.pickupTime}:00+08:00`);
  const phone = item.phone.replace(/[^+0-9]/g, "");
  return (
    <article aria-labelledby={item.reference} className="rounded-2xl border border-[#e4eaf2] bg-white p-5 text-sm [overflow-wrap:anywhere] sm:p-6">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-[#e4eaf2] pb-4">
        <h2 id={item.reference} className="font-mono font-bold">{item.reference}</h2>
        <span className={`rounded-full px-3 py-1 text-xs font-semibold capitalize ${statusStyle[status]}`}>{status}</span>
        {proposal && <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900">Change requested</span>}
        {item.source && <span className="rounded-full bg-[#eef3ff] px-3 py-1 text-xs font-bold">{item.source}</span>}
        {status === "active" && pastReturn && <strong className="text-red-800">Return overdue</strong>}
        {status === "confirmed" && !beforePickup && (
          <strong className="text-amber-900">{pastReturn ? "Missed pick-up" : "Pick-up due"}</strong>
        )}
        <p className="text-xs text-[#60708a] sm:ml-auto">
          Received <time dateTime={item.createdAt}>{localTime.format(new Date(item.createdAt))}</time>
        </p>
      </header>
      <div className="grid gap-5 pt-4 md:grid-cols-2 lg:grid-cols-[1.1fr_1.8fr_1fr] lg:gap-8">
        <div>
          <h3 className="text-base font-bold">{item.name}</h3>
          <a href={`tel:${phone}`} className="mt-1 flex min-h-8 items-center gap-2 text-[#354ccd] hover:underline">
            <Phone size={15} className="shrink-0" aria-hidden="true" />{item.phone}
          </a>
          {item.email && (
            <a href={`mailto:${encodeURIComponent(item.email).replace("%40", "@")}`} className="flex min-h-8 items-center gap-2 text-[#354ccd] hover:underline">
              <Mail size={15} className="shrink-0" aria-hidden="true" />{item.email}
            </a>
          )}
        </div>
        <div>
          <h3 className="text-base font-bold">{item.vehicleName} · {quote.days} {quote.days === 1 ? "day" : "days"}</h3>
          <dl className="mt-2 grid gap-3 sm:grid-cols-2">
            <TripStop label="Pick-up" date={trip.pickupDate} time={trip.pickupTime} location={item.pickupLocation} />
            <TripStop label="Return" date={trip.returnDate} time={trip.returnTime} location={item.returnLocation} />
          </dl>
          {item.destination && <p className="mt-3"><strong>Destination</strong> · {item.destination}</p>}
          {item.purpose && <p><strong>Rental purpose</strong> · {item.purpose}</p>}
          {item.outsideSandakan !== undefined && <p><strong>Travel area</strong> · {item.outsideSandakan ? "Outside Sandakan" : "Sandakan"}</p>}
          {item.termsAcceptedAt && <p className="mt-2 text-xs text-[#60708a]">Terms accepted {localTime.format(new Date(item.termsAcceptedAt))}. Request the customer’s ID and driving licence before confirming.</p>}
          {item.extras.length > 0 && <p className="mt-3"><strong>Extras</strong> · {item.extras.join(", ")}</p>}
        </div>
        <div className="md:col-span-2 lg:col-span-1">
          <Charges quote={quote} title={proposal ? "Current total" : item.source ? "Total" : "Estimate"} agreed={item.agreedRental} />
        </div>
      </div>
      {proposal && (
        <section aria-label="Requested changes" className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-lg font-extrabold">Requested changes</h3>
            <time className="text-xs text-[#60708a]" dateTime={proposal.requestedAt}>{localTime.format(new Date(proposal.requestedAt))}</time>
          </div>
          {canApprove ? (
            <p className="mt-1">The booking above stays confirmed until you approve these changes.</p>
          ) : (
            <p className="mt-1 font-semibold text-amber-950">The original or requested pickup time has passed. You can only decline these changes. The original booking remains in place.</p>
          )}
          <div className="mt-4 grid gap-4 md:grid-cols-[1.5fr_1fr] md:gap-8">
            <div>
              <p className="text-base font-bold">{proposal.vehicleName} · {proposal.quote.days} {proposal.quote.days === 1 ? "day" : "days"}</p>
              <dl className="mt-2 grid gap-3 sm:grid-cols-2">
                <TripStop label="New pick-up" date={proposal.trip.pickupDate} time={proposal.trip.pickupTime} location={proposal.pickupLocation} />
                <TripStop label="New return" date={proposal.trip.returnDate} time={proposal.trip.returnTime} location={proposal.returnLocation} />
              </dl>
              <p className="mt-3"><strong>Destination</strong> · {proposal.destination}</p>
              <p><strong>Travel area</strong> · {proposal.outsideSandakan ? "Outside Sandakan" : "Sandakan"}</p>
            </div>
            <Charges quote={proposal.quote} title="Proposed total" />
          </div>
          <form action={reviewTripChange} aria-label={`Review changes to ${item.reference}`}
            className="mt-4 flex flex-wrap items-center justify-end gap-3 border-t border-amber-200 pt-4">
            <BookingFields context={context} />
            <input type="hidden" name="proposalId" value={proposal.id} />
            <p className="mr-auto max-w-sm text-sm text-[#60708a]">After your decision, you can send the confirmed trip and rental total via WhatsApp.</p>
            <button name="decision" value="decline" className="min-h-11 rounded-xl border border-[#ced8e6] bg-white px-4 font-bold hover:bg-rose-50">Decline changes</button>
            {canApprove && (
              <button name="decision" value="approve" className="min-h-11 rounded-xl bg-[#465fe9] text-white px-4 font-bold hover:bg-[#354ccd]">Approve changes</button>
            )}
          </form>
        </section>
      )}
      {!showingUpdate && <ChangeUpdate item={item} now={now} />}
      {item.payment && <BookingBalance reference={item.reference} summary={item.payment} />}
      {item.notes && (
        <div className="mt-4 rounded-xl bg-[#f5f7fc] p-4">
          <h3 className="mb-1 font-semibold">{item.source ? "Staff notes" : "Customer notes"}</h3>
          <p className="whitespace-pre-wrap">{item.notes}</p>
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <Link className="inline-flex min-h-11 items-center gap-2 font-semibold hover:underline"
          href={"/admin/calendar?" + new URLSearchParams({ date: trip.pickupDate, vehicleId: item.vehicleId })}>
          <CalendarDays size={16} /> View on calendar
        </Link>
        {(status === "confirmed" || status === "active") && !pastReturn && <SendWhatsApp reference={item.reference} />}
      </div>
      <HandoverHistory item={item} />
      {((status === "confirmed" && !pastReturn) || status === "active") && (
        <HandoverForm key={status} context={context} item={item} early={beforePickup} />
      )}
      {(status === "pending" || status === "confirmed") && (
        <form action={updateStatus} aria-label={`Update ${item.reference}`} className="mt-5 flex flex-wrap justify-end gap-3">
          <BookingFields context={context} />
          {status === "pending" ? (
            <>
              <input type="hidden" name="customerEditId" value={item.customerEditId ?? ""} />
              <button name="status" value="declined" className="min-h-11 flex-1 cursor-pointer rounded-xl border border-[#ced8e6] px-5 font-semibold hover:bg-rose-50 sm:flex-none">Decline</button>
              {beforePickup ? (
                <button name="status" value="confirmed" className="flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#465fe9] text-white px-5 font-bold hover:bg-[#354ccd] sm:flex-none">
                  <Check size={16} aria-hidden="true" /> Confirm
                </button>
              ) : <p className="self-center font-semibold text-amber-900">Pick-up time has passed</p>}
            </>
          ) : (
            <details className="text-right">
              <summary className="cursor-pointer py-2 font-medium">Manage booking</summary>
              {new Date(trip.pickupDate + "T" + trip.pickupTime + ":00+08:00").getTime() - now.getTime() <= 86_400_000 &&
                <p className="mb-2 max-w-sm font-semibold text-amber-900">The 24-hour cutoff has passed. Customer cancellations are no longer accepted or refundable. Use this only for an internal correction.</p>}
              <p className="mb-3 text-[#60708a]">Cancelling releases the car for these dates.</p>
              <button name="status" value="cancelled" className="min-h-11 cursor-pointer rounded-xl bg-red-800 px-5 font-bold text-white hover:bg-red-900">Cancel booking</button>
            </details>
          )}
        </form>
      )}
    </article>
  );
}

export default async function AdminBookingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireStaff();
  const params = await searchParams;
  const filter = filters.find((value) => value === params.status) ?? "all";
  const page = typeof params.page === "string" && /^[1-9]\d{0,5}$/.test(params.page) ? Number(params.page) : 1;
  const reference = typeof params.reference === "string" ? params.reference.trim().toUpperCase() : "";
  const invalid = reference !== "" && !/^GM-[A-F0-9]{12}$/.test(reference);
  const notice = typeof params.notice === "string" ? notices.get(params.notice) : undefined;
  const result = invalid ? null : await listRequests(filter, page, undefined, reference || undefined).catch(() => null);
  const reviewed = referenceSchema.safeParse(params.reviewed);
  const change = z.uuid().safeParse(params.change);
  const showDecision = reviewed.success && change.success;
  // Keep the queue and its filters intact, including when the last proposal has left the list.
  const decided = showDecision ? result?.items.find(item => item.reference === reviewed.data)
    ?? (await listRequests("all", 1, undefined, reviewed.data).catch(() => null))?.items[0] : undefined;
  const latest = decided && decided.changeDecisionId === change.data && decided.status === "confirmed" ? decided : null;
  const now = new Date();

  return (
    <div className="staff-workspace">
      <StaffHeader active="bookings" />
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-8 sm:py-12">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Rental requests</h1>
          <Link href="/admin/calendar/new" className="ml-auto flex min-h-11 items-center gap-2 rounded-xl bg-[#465fe9] text-white px-4 text-sm font-bold hover:bg-[#354ccd]">
            <Plus size={17} /> Add booking
          </Link>
          <form action="/admin/bookings" method="get">
            <input type="hidden" name="status" value={filter} />
            <input type="hidden" name="page" value={page} />
            {reference && !invalid && <input type="hidden" name="reference" value={reference} />}
            <button className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold hover:underline">
              <RefreshCw size={15} aria-hidden="true" /> Refresh
            </button>
          </form>
        </div>
        <p className="mt-2 text-sm text-[#60708a]">Times are local to Sabah. Let customers know about changes by WhatsApp, phone or email.</p>
        <div className="my-6 flex flex-wrap items-center justify-between gap-4">
          <nav aria-label="Filter requests by status" className="flex flex-wrap gap-2">
            {filters.map((value) => (
              <Link
                key={value}
                href={inboxUrl(value, 1, invalid ? "" : reference)}
                aria-current={filter === value ? "page" : undefined}
                className={`rounded-full border px-4 py-2.5 text-sm font-medium capitalize ${filter === value ? "border-[#465fe9] bg-[#465fe9] text-white" : "border-[#e4eaf2] bg-white hover:bg-[#eef3ff]"}`}
              >
                {value === "changes" ? "Change requests" : value}
              </Link>
            ))}
          </nav>
          <form action="/admin/bookings" role="search" className="flex w-full items-center gap-2 sm:w-auto">
            <input type="hidden" name="status" value={filter} />
            <input
              key={invalid ? "invalid" : reference}
              type="search"
              name="reference"
              aria-label="Booking reference"
              defaultValue={invalid ? "" : reference}
              placeholder="Booking reference"
              maxLength={15}
              autoComplete="off"
              spellCheck="false"
              className="h-11 min-w-0 flex-1 rounded-xl border border-[#ced8e6] bg-white px-3 text-base sm:w-52 sm:text-sm"
            />
            <button aria-label="Find request" className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-xl bg-[#202d46] text-white hover:bg-[#334463]">
              <Search size={18} aria-hidden="true" />
            </button>
            {reference && <Link href={inboxUrl(filter)} className="py-2 text-sm underline">Clear</Link>}
          </form>
        </div>
        {params.notice === "manual" && reference && result?.items[0]?.source && result.items[0].status === "confirmed" && (
          <p role="status" className="mb-4 rounded-xl bg-emerald-100 p-4 text-sm font-semibold text-emerald-950">
            Booking confirmed. The car is reserved. You can now share the confirmation via WhatsApp.
          </p>
        )}
        {showDecision && (latest ? <ChangeUpdate item={latest} now={now} banner /> : (
          <p role="status" className="mb-4 rounded-xl bg-amber-100 p-4 text-sm text-amber-950">
            This update is no longer available. Check the latest booking before contacting the customer.
          </p>
        ))}
        {notice && (
          <p role="status" className={`mb-4 rounded-xl p-4 text-sm font-medium ${["updated", "pickup", "return"].includes(String(params.notice)) ? "bg-emerald-100 text-emerald-950" : "bg-amber-100 text-amber-950"}`}>
            {notice}
          </p>
        )}
        {invalid ? (
          <p role="alert" className="rounded-xl bg-amber-100 p-4 text-amber-950">Enter the full reference, including GM- and the 12 characters that follow.</p>
        ) : !result ? (
          <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-900">Couldn’t load requests. Please refresh the inbox.</p>
        ) : result.items.length === 0 ? (
          <div className="rounded-2xl border border-[#e4eaf2] bg-white px-4 py-14 text-center" role="status">
            <Inbox className="mx-auto mb-4 text-[#60708a]" size={28} aria-hidden="true" />
            <p className="font-semibold">{reference ? "No matching request in this view" : page > 1 ? "No more requests" : filter === "all" ? "No requests yet" : filter === "changes" ? "No change requests" : `No ${filter} requests`}</p>
            {!reference && filter === "all" && page === 1 ? (
              <p className="mt-1 text-sm text-[#60708a]">New rental requests will appear here.</p>
            ) : <Link href="/admin/bookings" className="mt-3 inline-block text-sm underline">View all requests</Link>}
          </div>
        ) : (
          <div className="space-y-4">
            {result.items.map((item) => <RequestCard key={item.reference} item={item} filter={filter} page={page} reference={reference} now={now} showingUpdate={item.reference === latest?.reference} />)}
          </div>
        )}
        {result && (page > 1 || result.hasMore) && (
          <nav aria-label="Request pages" className="mt-6 flex items-center justify-between gap-3 text-sm font-medium">
            {page > 1 ? <Link href={inboxUrl(filter, page - 1, reference)} className="flex items-center gap-2 py-3 hover:underline"><ArrowLeft size={16} aria-hidden="true" /> Previous</Link> : <span />}
            <span>Page {page}</span>
            {result.hasMore ? <Link href={inboxUrl(filter, page + 1, reference)} className="flex items-center gap-2 py-3 hover:underline">Next <ArrowRight size={16} aria-hidden="true" /></Link> : <span />}
          </nav>
        )}
      </main>
    </div>
  );
}
