"use client";

import { PickupLink } from "@/components/booking/pickup-link";
import { useState, type ReactNode } from "react";
import { CalendarCheck, CalendarX, Car, CircleCheck, Clock, Copy, Printer } from "lucide-react";
import { dayLabel, timeLabel } from "@/lib/format-trip";
import type { PublicTripChange } from "@/lib/customer-trip";
import type { estimate, Trip } from "@/lib/rental";
import { formatCurrency } from "@/lib/utils";
import "./request-print.css";

const statusInfo = {
  pending: {
    title: "Pending", icon: Clock,
    message: "The team will check availability and contact you about the price and pickup. Please wait for confirmation before travelling.",
  },
  confirmed: {
    title: "Confirmed", icon: CalendarCheck,
    message: "Your car is reserved. Keep your reference handy and follow the pickup instructions from the rental team.",
  },
  active: {
    title: "Active", icon: Car,
    message: "Your rental is underway. Check your return time in your trip details. Contact the team if your plans change.",
  },
  returned: {
    title: "Returned", icon: CircleCheck,
    message: "The team has recorded the return of your car. Keep this summary for your records.",
  },
  declined: {
    title: "Declined", icon: CalendarX,
    message: "The team couldn’t accept this request. You can try a different car or change your dates.",
  },
  cancelled: {
    title: "Cancelled", icon: CalendarX,
    message: "This request is closed. You can submit a new request if you still need a car.",
  },
};

export type Receipt = { reference: string; status: keyof typeof statusInfo };
export type CustomerRequest = Receipt & {
  receiptAvailable?: boolean;
  proposedTrip?: PublicTripChange;
  changeOutcome?: "approved" | "declined" | "replaced";
  vehicleName: string;
  pickupLocation: string;
  returnLocation: string;
  trip: Trip;
  extras: string[];
  quote: ReturnType<typeof estimate>;
};

export const referencePattern = /^GM-[A-F0-9]{12}$/;

export function isReceipt(value: unknown): value is Receipt {
  return !!value && typeof value === "object" && "reference" in value && "status" in value
    && typeof value.reference === "string" && referencePattern.test(value.reference)
    && typeof value.status === "string" && Object.hasOwn(statusInfo, value.status);
}

export function isCustomerRequest(value: unknown): value is CustomerRequest {
  if (!isReceipt(value)) return false;
  const data = value as Partial<CustomerRequest>;
  return [data.vehicleName, data.pickupLocation, data.returnLocation, data.trip?.pickupDate,
    data.trip?.pickupTime, data.trip?.returnDate, data.trip?.returnTime].every(item => typeof item === "string")
    && [data.quote?.days, data.quote?.total, data.quote?.deposit, data.quote?.rental, data.quote?.extras].every(Number.isFinite)
    && Array.isArray(data.extras) && data.extras.every(item => typeof item === "string");
}

// Store only the reference in this tab. Keep a memory fallback for private browsing.
let recentReference = "";

export function rememberReference(reference: string) {
  recentReference = reference;
  try { sessionStorage.setItem("gm-last-request", reference); } catch { /* In-memory only. */ }
}

export function lastReference() {
  if (recentReference) return recentReference;
  try {
    const saved = sessionStorage.getItem("gm-last-request");
    return saved && referencePattern.test(saved) ? saved : "";
  } catch { return ""; }
}

function ChangeSummary({ plan }: { plan: PublicTripChange }) {
  const { trip, quote } = plan;
  return (
    <section className="mt-4 space-y-2 rounded-xl bg-white p-4 text-sm leading-relaxed wrap-anywhere">
      <h3 className="font-extrabold">Changes awaiting staff approval</h3>
      <p>Your current booking stays confirmed until staff approve the following changes.</p>
      <p className="font-bold">{plan.vehicleName} · {plan.destination}</p>
      <p>Pick-up at {plan.pickupLocation}<br />{dayLabel(trip.pickupDate)} · {timeLabel(trip.pickupTime)}
        <PickupLink pin={trip.pickupPin} label="Proposed pick-up" />
      </p>
      <p>Return at {plan.returnLocation}<br />{dayLabel(trip.returnDate)} · {timeLabel(trip.returnTime)}
        <PickupLink pin={trip.returnPin} label="Proposed drop-off" />
      </p>
      <p className="font-bold">Proposed total {formatCurrency(quote.total)} · Separate deposit {formatCurrency(quote.deposit)}</p>
    </section>
  );
}

export function RequestDetails({ request, actions }: { request: Receipt | CustomerRequest; actions?: ReactNode }) {
  const [copyMessage, setCopyMessage] = useState("");
  const { reference, status } = request;
  const details = isCustomerRequest(request) ? request : null;
  const { title, icon: Icon, message } = statusInfo[status];
  async function copy() {
    try {
      await navigator.clipboard.writeText(reference);
      setCopyMessage("Reference copied.");
    } catch {
      setCopyMessage("Select the reference above to copy it manually.");
    }
  }

  return (
    <article className="rental-ticket mt-6 overflow-hidden rounded-[20px] border border-[var(--line)]">
      <p className="hidden print:block text-xl font-extrabold">GM Car Rental · Sandakan, Sabah</p>
      <div className="bg-[var(--soft)] p-5 sm:p-7">
        <div role="status" aria-atomic="true">
          <h2 className="flex items-center gap-2 text-xl font-extrabold tracking-tight">
            <Icon size={21} aria-hidden="true" /> {title}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">{message}</p>
        </div>
        <p className="mt-5 text-xs font-bold text-[var(--muted)]">Request reference</p>
        <p className="select-all font-mono text-[clamp(20px,5vw,28px)] font-bold">{reference}</p>
        <div className="no-print">
          <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1">
            <button type="button" className="text-link min-h-9" onClick={copy}>
              <Copy size={15} aria-hidden="true" />Copy reference
            </button>
            {details && <button type="button" className="text-link min-h-9" onClick={() => window.print()}>
              <Printer size={15} aria-hidden="true" />Print trip
            </button>}
          </div>
          <p aria-live="polite" className="text-sm text-[var(--muted)]">{copyMessage}</p>
          {details?.proposedTrip && <ChangeSummary plan={details.proposedTrip} />}
          {details?.changeOutcome && <p className="mt-4 rounded-xl bg-white p-4 text-sm font-bold">
            {details.changeOutcome === "approved" ? "Staff approved your changes. Your updated trip is shown below." :
              details.changeOutcome === "declined" ? "Staff declined your changes. Your original booking is still confirmed." :
                "Staff updated your trip directly. Please check the latest booking below."}
          </p>}
          {actions}
        </div>
      </div>
      {details && <TripDetails request={details} />}
    </article>
  );
}

function TripDetails({ request }: { request: CustomerRequest }) {
  const { status, trip, quote, extras } = request;
  return (
    <div className="p-5 [overflow-wrap:anywhere] sm:p-7">
      <h3 className="text-xl font-extrabold tracking-tight">{request.vehicleName}</h3>
      <p className="mt-1 text-xs text-[var(--muted)]">All times are local to Sabah (UTC+8).</p>
      <dl>
        <div className="stop">
          <dt>Pick-up</dt>
          <dd>{request.pickupLocation}<br />{dayLabel(trip.pickupDate)} · {timeLabel(trip.pickupTime)}
            <PickupLink pin={trip.pickupPin} label="Pick-up" />
          </dd>
        </div>
        <div className="stop">
          <dt>Drop-off</dt>
          <dd>{request.returnLocation}<br />{dayLabel(trip.returnDate)} · {timeLabel(trip.returnTime)}
            <PickupLink pin={trip.returnPin} label="Drop-off" />
          </dd>
        </div>
        {extras.length > 0 && <div className="stop"><dt>Extras</dt><dd>{extras.join(", ")}</dd></div>}
      </dl>
      <dl className="totals">
        <div><dt>Rental · {quote.days} {quote.days === 1 ? "day" : "days"}</dt><dd>{formatCurrency(quote.rental)}</dd></div>
        {!!quote.pickupFee && <div><dt>Pickup fee</dt><dd>{formatCurrency(quote.pickupFee)}</dd></div>}
        {!!quote.returnFee && <div><dt>Return fee</dt><dd>{formatCurrency(quote.returnFee)}</dd></div>}
        {!!quote.outsideFee && <div><dt>Outside Sandakan · {quote.days} × RM50</dt><dd>{formatCurrency(quote.outsideFee)}</dd></div>}
        {quote.extras > 0 && <div><dt>Extras</dt><dd>{formatCurrency(quote.extras)}</dd></div>}
        <div className="total gap-2"><dt>Estimated total</dt><dd>{formatCurrency(quote.total)}</dd></div>
        <div><dt>Separate deposit</dt><dd>{formatCurrency(quote.deposit)}</dd></div>
      </dl>
      <p className="sample-note">{status === "pending" ? "No payment has been taken." : "Check final charges with the rental team."}</p>
    </div>
  );
}
