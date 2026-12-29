import { PickupLink } from "@/components/booking/pickup-link";
import { needsAreaReview, validAreaQuote } from "@/lib/travel-area";
import { DeleteRecord, ListWorkspace } from "@/app/admin/cleanup/delete-record";
import Link from "next/link";
import { z } from "zod";
import { ArrowLeft, ArrowRight, CalendarDays, Check, ChevronDown, Inbox, Mail, MessageCircle, Phone, Plus, RefreshCw, Search } from "lucide-react";
import { reviewTripChange, updateStatus } from "@/lib/server/actions";
import { listRequests, referenceSchema, type StaffRequest } from "@/lib/server/requests";
import type { PaymentSummary } from "@/lib/payments";
import { requireStaff } from "@/lib/server/staff";
import { canShareChange, whatsAppNumber } from "@/lib/whatsapp";
import { dayLabel, timeLabel } from "@/lib/format-trip";
import "./request-list.css";
import { formatCurrency } from "@/lib/utils";
import { BookingFields, HandoverForm, HandoverHistory, localTime } from "./handover";
import { StaffHeader } from "./staff-header";
import { SendWhatsApp } from "./copy-booking";
import { BookingBalance } from "./booking-balance";
import { PaymentChanges } from "../payments/payment-changes";

export const metadata = {
  title: "Bookings",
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

const cancellationClosed = "Cancellation closed. Confirmed bookings cannot be cancelled or refunded within 24 hours of pick-up.";
const areaNotice = "Check the travel area and charges. Correct the booking in Calendar or ask the customer for a new request.";
const areaReview = "Check with the customer that every stop is within Sandakan before approving this price.";
const notices = new Map([
  ["area", areaNotice],
  ["cancellation-closed", cancellationClosed],
  ["updated", "Status updated. Please contact the customer to let them know."],
  ["change-conflict", "The car, availability, rates or location settings may have changed. Review the current booking. If needed, decline the changes and ask the customer to submit a new change request."],
  ["pickup", "Pick-up recorded. The car is now out on rental."],
  ["return", "Return recorded. The car is checked in."],
  ["payment", "Pick-up blocked. Record the full rent and security deposit in Manage payments, then reopen this booking."],
  ["denied", "Pick-up blocked. Only the Super Admin can override the payment requirement."],
  ["override-invalid", "Nothing saved. Confirm the payment override and enter a reason of 3 to 300 characters."],
  ["conflict", "This car is unavailable. Check the booking calendar for other bookings or blocked dates."],
  ["invalid", "Check the odometer, fuel level and notes. Early pick-up requires confirmation."],
  ["stale", "Nothing saved. The booking or its payments changed, or the pick-up time has passed. Review the current details before trying again."],
  ["offline", "We couldn’t verify the change. Refresh the inbox to check the current status."],
]);

function inboxUrl(filter: Filter, page = 1, reference = "") {
  const query = new URLSearchParams({ status: filter, page: String(page) });
  if (reference) query.set(referenceSchema.safeParse(reference).success ? "reference" : "q", reference);
  return `/admin/bookings?${query}`;
}

function TripStop({ label, location, date, time, pin }: {
  label: string; location: string; date: string; time: string; pin?: StaffRequest["trip"]["pickupPin"];
}) {
  const timestamp = `${date}T${time}:00+08:00`;
  return (
    <div>
      <dt className="text-xs font-medium text-[#52695f]">{label}</dt>
      <dd>
        <time dateTime={timestamp} className="block font-semibold">{localTime.format(new Date(timestamp))}</time>
        <span className="text-[#52695f]">{location}</span>
        <PickupLink pin={pin} label={label} />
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
      <div className="flex justify-between gap-3 border-t border-[#e5ece7] pt-1 text-[#52695f]"><dt>Separate deposit</dt><dd>{formatCurrency(quote.deposit)}</dd></div>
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
          {" · "}{item.name} · {item.vehicleName} ({item.vehicleId.toUpperCase()}) · {formatCurrency(item.quote.total)}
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

function RequestRow({ item, filter, page, reference, now, showingUpdate, expanded, isSuperAdmin }: {
  isSuperAdmin: boolean;
  expanded: boolean;
  showingUpdate: boolean;
  item: StaffRequest & { payment: PaymentSummary | null; staffVersion: string }; filter: Filter; page: number; reference: string; now: Date;
}) {
  const { trip, quote, status } = item;
  const context = { reference: item.reference, staffVersion: item.staffVersion, referenceFilter: reference, filter, page };
  const pickupAt = new Date(`${trip.pickupDate}T${trip.pickupTime}:00+08:00`);
  const beforePickup = now < pickupAt;
  const pastReturn = now >= new Date(`${trip.returnDate}T${trip.returnTime}:00+08:00`);
  const proposal = status === "confirmed" ? item.proposedTrip : undefined;
  const checkPrice = status === "pending" && !validAreaQuote(item);
  const checkProposal = proposal && !validAreaQuote(proposal);
  const canApprove = proposal && !checkProposal && beforePickup &&
    now < new Date(`${proposal.trip.pickupDate}T${proposal.trip.pickupTime}:00+08:00`);
  const phone = item.phone.replace(/[^+0-9]/g, "");
  return (
    <article aria-labelledby={item.reference} className="request-item">
      <details className="request-row" open={expanded}>
        <summary className="request-grid">
          <span className="rq-customer">
            <strong title={item.name}>{item.name}</strong>
            <small id={item.reference}>{item.reference}</small>
          </span>
          <span className="rq-car">
            <strong title={item.vehicleName}>{item.vehicleName}</strong>
            <small className="wrap-anywhere">{item.vehicleId.toUpperCase()} · {quote.days} {quote.days === 1 ? "day" : "days"}</small>
          </span>
          <span className="rq-start">
            <span className="rq-label">Pick-up</span>
            <strong>{dayLabel(trip.pickupDate)}</strong>
            <small>{timeLabel(trip.pickupTime)}</small>
          </span>
          <span className="rq-end">
            <span className="rq-label">Return</span>
            <strong>{dayLabel(trip.returnDate)}</strong>
            <small>{timeLabel(trip.returnTime)}</small>
          </span>
          <span className="rq-price">
            <span className="rq-label">Rental</span>
            <strong>{formatCurrency(quote.total)}</strong>
            <small data-paid={item.payment?.state === "Paid"}>{item.payment?.state ??
              (status === "pending" ? "Estimated" : "Closed")}</small>
          </span>
          <span className="rq-status">
            <span className={"rq-badge " + statusStyle[status]}>{status}</span>
            {proposal && <small>Change requested</small>}
            {status === "active" && pastReturn && <small>Return overdue</small>}
            {status === "confirmed" && !beforePickup && <small>{pastReturn ? "Missed pick-up" : "Pick-up due"}</small>}
          </span>
          <span className="rq-toggle"><ChevronDown size={17} aria-hidden="true" /></span>
        </summary>
        <div className="rq-expanded" data-status={status}>
          <header className="flex flex-wrap items-center gap-2 text-xs text-[#52695f]">
            <h2 className="font-extrabold text-sm text-[#102e26]">Booking details</h2>
            {item.source && <span className="rounded-full bg-[#edf4ef] px-3 py-1 font-bold">{item.source}</span>}
            <p className="sm:ml-auto">
              Received <time dateTime={item.createdAt}>{localTime.format(new Date(item.createdAt))}</time>
            </p>
          </header>
          <div className="grid gap-5 pt-4 md:grid-cols-2 lg:grid-cols-[1.1fr_1.8fr_1fr] lg:gap-8">
            <div>
              <h3 className="text-base font-bold">{item.name}</h3>
              <a href={`tel:${phone}`} className="mt-1 flex min-h-8 items-center gap-2 text-[#20634c] hover:underline">
                <Phone size={15} className="shrink-0" aria-hidden="true" />{item.phone}
              </a>
              {item.email && (
                <a href={`mailto:${encodeURIComponent(item.email).replace("%40", "@")}`} className="flex min-h-8 items-center gap-2 text-[#20634c] hover:underline">
                  <Mail size={15} className="shrink-0" aria-hidden="true" />{item.email}
                </a>
              )}
            </div>
            <div>
              <h3 className="text-base font-bold">{item.vehicleName} · {quote.days} {quote.days === 1 ? "day" : "days"} · {item.vehicleId.toUpperCase()}</h3>
              <dl className="mt-2 grid gap-3 sm:grid-cols-2">
                <TripStop label="Pick-up" date={trip.pickupDate} time={trip.pickupTime} location={item.pickupLocation} pin={trip.pickupPin} />
                <TripStop label="Return" date={trip.returnDate} time={trip.returnTime} location={item.returnLocation} pin={trip.returnPin} />
              </dl>
              {item.destination && <p className="mt-3"><strong>Destination</strong> · {item.destination}</p>}
              {item.purpose && <p><strong>Rental purpose</strong> · {item.purpose}</p>}
              {item.outsideSandakan !== undefined && <p><strong>Travel area</strong> · {item.outsideSandakan ? "Outside Sandakan" : "Sandakan"}</p>}
              {status === "pending" && !checkPrice && needsAreaReview(item) && <p className="mt-2 text-sm font-bold text-amber-900">{areaReview}</p>}
              {item.termsAcceptedAt && <p className="mt-2 text-xs text-[#52695f]">Terms accepted {localTime.format(new Date(item.termsAcceptedAt))}. Request the customer’s ID and driving licence before confirming.</p>}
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
                <time className="text-xs text-[#52695f]" dateTime={proposal.requestedAt}>{localTime.format(new Date(proposal.requestedAt))}</time>
              </div>
              {checkProposal ? (
                <p className="mt-1 font-semibold text-amber-950">This price does not match the travel area. Decline this change and ask the customer to resubmit it.</p>
              ) : canApprove ? (
                <p className="mt-1">The booking above stays confirmed until you approve these changes.</p>
              ) : (
                <p className="mt-1 font-semibold text-amber-950">The original or requested pickup time has passed. You can only decline these changes. The original booking remains in place.</p>
              )}
              <div className="mt-4 grid gap-4 md:grid-cols-[1.5fr_1fr] md:gap-8">
                <div>
                  <p className="text-base font-bold">{proposal.vehicleName} · {proposal.quote.days} {proposal.quote.days === 1 ? "day" : "days"} · {proposal.vehicleId.toUpperCase()}</p>
                  <dl className="mt-2 grid gap-3 sm:grid-cols-2">
                    <TripStop label="New pick-up" date={proposal.trip.pickupDate} time={proposal.trip.pickupTime} location={proposal.pickupLocation} pin={proposal.trip.pickupPin} />
                    <TripStop label="New return" date={proposal.trip.returnDate} time={proposal.trip.returnTime} location={proposal.returnLocation} pin={proposal.trip.returnPin} />
                  </dl>
                  <p className="mt-3"><strong>Destination</strong> · {proposal.destination}</p>
                  {canApprove && needsAreaReview(proposal) && <p className="my-1 text-sm font-bold text-amber-900">{areaReview}</p>}
                  <p><strong>Travel area</strong> · {proposal.outsideSandakan ? "Outside Sandakan" : "Sandakan"}</p>
                </div>
                <Charges quote={proposal.quote} title="Proposed total" />
              </div>
              <form action={reviewTripChange} aria-label={`Review changes to ${item.reference}`}
                className="mt-4 flex flex-wrap items-center justify-end gap-3 border-t border-amber-200 pt-4">
                <BookingFields context={context} />
                <input type="hidden" name="proposalId" value={proposal.id} />
                <p className="mr-auto max-w-sm text-sm text-[#52695f]">After your decision, you can send the confirmed trip and rental total via WhatsApp.</p>
                <button name="decision" value="decline" className="min-h-11 rounded-xl border border-[#becdc6] bg-white px-4 font-bold hover:bg-rose-50">Decline changes</button>
                {canApprove && (
                  <button name="decision" value="approve" className="min-h-11 rounded-xl bg-[#d3fa62] px-4 font-bold hover:bg-[#c4ed48]">Approve changes</button>
                )}
              </form>
            </section>
          )}
          {!showingUpdate && <ChangeUpdate item={item} now={now} />}
          {item.payment && <BookingBalance reference={item.reference} summary={item.payment} />}
          {isSuperAdmin && <PaymentChanges reference={item.reference} />}
          {item.notes && (
            <div className="mt-4 rounded-xl bg-[#f5f8f6] p-4">
              <h3 className="mb-1 font-semibold">{item.source ? "Staff notes" : "Customer notes"}</h3>
              <p className="whitespace-pre-wrap">{item.notes}</p>
            </div>
          )}
          <div className="rq-links mt-4 flex flex-wrap items-center justify-between gap-2">
            <Link className="inline-flex min-h-11 items-center gap-2 font-semibold hover:underline"
              href={"/admin/calendar?" + new URLSearchParams({ date: trip.pickupDate, vehicleId: item.vehicleId })}>
              <CalendarDays size={16} /> View on calendar
            </Link>
            {(status === "confirmed" || status === "active") && !pastReturn && <SendWhatsApp reference={item.reference} />}
          </div>
          <HandoverHistory item={item} />
          {((status === "confirmed" && !pastReturn) || status === "active") && (
            <HandoverForm key={item.staffVersion} context={context} item={item} early={beforePickup} canOverride={isSuperAdmin} />
          )}
          {(status === "pending" || status === "confirmed") && (
            <form action={updateStatus} aria-label={`Update ${item.reference}`} className="mt-5 flex flex-wrap justify-end gap-3">
              <BookingFields context={context} />
              {status === "pending" ? (
                <>
                  <button name="status" value="declined" className="min-h-11 flex-1 cursor-pointer rounded-xl border border-[#becdc6] px-5 font-semibold hover:bg-rose-50 sm:flex-none">Decline</button>
                  {checkPrice ? <p className="self-center font-semibold text-amber-900">{areaNotice}</p> : beforePickup ? (
                    <button name="status" value="confirmed" className="flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#d3fa62] px-5 font-bold hover:bg-[#c4ed48] sm:flex-none">
                      <Check size={16} aria-hidden="true" /> Confirm
                    </button>
                  ) : <p className="self-center font-semibold text-amber-900">Pick-up time has passed</p>}
                </>
              ) : pickupAt.getTime() - now.getTime() <= 86_400_000 ? (
                <p className="w-full rounded-xl bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-950">
                  {cancellationClosed}
                </p>
              ) : (
                <details className="text-right">
                  <summary className="cursor-pointer py-2 font-medium">Manage booking</summary>
                  <p className="mb-3 max-w-sm text-[#52695f]">
                    Cancelling releases the car for these dates. Payments will show any rent paid and security held as due back to the customer. No money is transferred automatically.
                  </p>
                  <button name="status" value="cancelled" className="min-h-11 cursor-pointer rounded-xl bg-red-800 px-5 font-bold text-white hover:bg-red-900">Cancel booking</button>
                </details>
              )}
            </form>
          )}
        </div>
      </details>
      {isSuperAdmin && <DeleteRecord kind="booking" id={item.reference} label={item.reference} compact />}
    </article>
  );
}

export default async function AdminBookingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireStaff();
  const isSuperAdmin = user.id === "superadmin" && user.role === "admin";
  const params = await searchParams;
  const filter = filters.find((value) => value === params.status) ?? "all";
  const page = typeof params.page === "string" && /^[1-9]\d{0,5}$/.test(params.page) ? Number(params.page) : 1;
  const term = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  const reference = typeof params.reference === "string" ? params.reference.trim().toUpperCase()
    : referenceSchema.safeParse(term).data ?? "";
  const search = reference || term;
  const invalid = reference !== "" && !referenceSchema.safeParse(reference).success;
  const notice = typeof params.notice === "string" ? notices.get(params.notice) : undefined;
  const result = invalid ? null : await listRequests(filter, page, undefined, reference, reference ? "" : term).catch(() => null);
  const selected = reference || referenceSchema.safeParse(params.open).data;
  const success = params.notice === "updated" || params.notice === "pickup" || params.notice === "return";
  // A status transition may remove the row from the staff member’s current queue.
  const moved = (success || params.notice === "stale") && result && selected && !result.items.some(item => item.reference === selected)
    ? (await listRequests("all", 1, undefined, selected).catch(() => null))?.items[0] : undefined;
  const reviewed = referenceSchema.safeParse(params.reviewed);
  const change = z.uuid().safeParse(params.change);
  const showDecision = reviewed.success && change.success;
  // Keep the queue and its filters intact, including when the last proposal has left the list.
  const decided = showDecision ? result?.items.find(item => item.reference === reviewed.data)
    ?? (await listRequests("all", 1, undefined, reviewed.data).catch(() => null))?.items[0] : undefined;
  const latest = decided && decided.changeDecisionId === change.data && decided.status === "confirmed" ? decided : null;
  const now = new Date();

  return (
    <ListWorkspace>
      <StaffHeader active="bookings" />
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-8 sm:py-12">
        <div className="rq-top">
          <div>
            <h1>Bookings</h1>
            <p>Open a booking to see details or make changes. Times are local to Sabah.</p>
          </div>
          <form action="/admin/bookings" method="get">
            <input type="hidden" name="status" value={filter} />
            <input type="hidden" name="page" value={page} />
            {search && !invalid && <input type="hidden" name={reference ? "reference" : "q"} value={search} />}
            <button aria-label="Refresh" title="Refresh"><RefreshCw size={17} aria-hidden="true" /></button>
          </form>
          {isSuperAdmin && <Link className="rq-bulk" href="/admin/cleanup" prefetch={false}>Bulk delete</Link>}
          <Link href="/admin/calendar/new"><Plus size={17} aria-hidden="true" /> Add booking</Link>
        </div>
        <div className="staff-list-tools">
          <nav aria-label="Filter requests by status">
            {filters.map((value) => (
              <Link key={value} href={inboxUrl(value, 1, invalid ? "" : search)}
                aria-current={filter === value ? "page" : undefined}>
                {value === "changes" ? "Change requests" : value.charAt(0).toUpperCase() + value.slice(1)}
              </Link>
            ))}
          </nav>
          <form action="/admin/bookings" role="search">
            <input type="hidden" name="status" value={filter} />
            <div>
              <span className="sr-only" id="rq-search-tip">Search by name, car or booking reference</span>
              <input key={search} type="search" name="q" aria-label="Booking reference"
                aria-describedby="rq-search-tip" defaultValue={invalid ? "" : search}
                placeholder="Name, car or reference" maxLength={100} autoComplete="off" spellCheck="false" />
              <button aria-label="Find request"><Search size={17} aria-hidden="true" /></button>
            </div>
            {search && <Link href={inboxUrl(filter)}>Clear</Link>}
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
          <div role="status" className={`mb-4 rounded-xl p-4 text-sm font-medium ${success ? "bg-emerald-100 text-emerald-950" : "bg-amber-100 text-amber-950"}`}>
            <p>{notice}</p>
            {moved && <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-2">
              <Link href={inboxUrl("all", 1, moved.reference)} className="min-w-0 flex-1 basis-64 font-bold underline underline-offset-2 wrap-anywhere">
                Open {moved.reference} · {moved.vehicleName} ({moved.vehicleId.toUpperCase()}) · {moved.status}
              </Link>
              {moved.payment && <Link href={"/admin/payments?reference=" + moved.reference}
                className="inline-flex min-h-11 items-center font-bold underline underline-offset-2">Manage payments</Link>}
              {(moved.status === "confirmed" || moved.status === "active") &&
                now < new Date(moved.trip.returnDate + "T" + moved.trip.returnTime + ":00+08:00") &&
                <SendWhatsApp reference={moved.reference} />}
            </div>}
          </div>
        )}
        {invalid ? (
          <p role="alert" className="rounded-xl bg-amber-100 p-4 text-amber-950">Enter the full reference, including GM- and the 12 characters that follow.</p>
        ) : !result ? (
          <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-900">Couldn’t load requests. Please refresh the inbox.</p>
        ) : result.items.length === 0 ? (
          <div className="rounded-2xl border border-[#dce5df] bg-white px-4 py-14 text-center" role="status">
            <Inbox className="mx-auto mb-4 text-[#52695f]" size={28} aria-hidden="true" />
            <p className="font-semibold">{search ? "No matching request in this view" : page > 1 ? "No more requests" : filter === "all" ? "No requests yet" : filter === "changes" ? "No change requests" : `No ${filter} requests`}</p>
            {!search && filter === "all" && page === 1 ? (
              <p className="mt-1 text-sm text-[#52695f]">New rental requests will appear here.</p>
            ) : <Link href="/admin/bookings" className="mt-3 inline-block text-sm underline">View all requests</Link>}
          </div>
        ) : (
          <section className="request-list" data-deletable={isSuperAdmin} aria-label="Bookings">
            <div className="request-grid rq-columns" aria-hidden="true">
              <span>Customer / Reference</span><span>Car</span><span>Pick-up</span>
              <span>Return</span><span className="rq-price">Rental</span><span>Status</span><span />
            </div>
            {result.items.map(item => <RequestRow key={item.reference} item={item} isSuperAdmin={isSuperAdmin} filter={filter} page={page}
              reference={search} now={now} expanded={item.reference === selected}
              showingUpdate={item.reference === latest?.reference} />)}
          </section>
        )}
        {result && (page > 1 || result.hasMore) && (
          <nav aria-label="Request pages" className="mt-6 flex items-center justify-between gap-3 text-sm font-medium">
            {page > 1 ? <Link href={inboxUrl(filter, page - 1, search)} className="flex items-center gap-2 py-3 hover:underline"><ArrowLeft size={16} aria-hidden="true" /> Previous</Link> : <span />}
            <span>Page {page}</span>
            {result.hasMore ? <Link href={inboxUrl(filter, page + 1, search)} className="flex items-center gap-2 py-3 hover:underline">Next <ArrowRight size={16} aria-hidden="true" /></Link> : <span />}
          </nav>
        )}
      </main>
    </ListWorkspace>
  );
}
