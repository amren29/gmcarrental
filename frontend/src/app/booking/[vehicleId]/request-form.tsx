"use client";

import { requiresOutside } from "@/lib/travel-area";

import { validBookingPhone } from "@/lib/booking-phone";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ArrowRight, CircleCheck, RefreshCw, X } from "lucide-react";
import { StopPicker } from "@/components/booking/stop-picker";
import { PickupLink } from "@/components/booking/pickup-link";
import { pickupName, returnName, pinError, AIRPORT_ID } from "@/lib/airport-pickup";
import { RentalSteps } from "@/components/booking/rental-steps";
import { Summary } from "@/components/booking/summary";
import { reselectMessage, useMapDraft } from "@/components/booking/map-draft";
import { useRequestDraft } from "@/components/booking/request-draft";
import { useSettings } from "@/components/site-settings";
import { formatCurrency } from "@/lib/utils";
import { estimate, isOpen, OUTSIDE_DAILY_FEE, tripQuery, type Trip } from "@/lib/rental";
import { tripLines } from "@/lib/format-trip";
import { isReceipt, rememberReference, RequestDetails, type CustomerRequest } from "@/app/request-status/request-details";
import type { FleetCar } from "@/lib/fleet-fields";

function ReceiptView({ request }: { request: CustomerRequest }) {
  return (
    <section className="mx-auto max-w-xl py-4 sm:py-8 print:py-0">
      <div className="no-print">
        <CircleCheck size={45} className="mb-4" aria-hidden="true" />
        <h1 className="page-heading">Request received</h1>
        <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">
          Save your reference to track your request. Staff will contact you to confirm your booking.
        </p>
      </div>
      <RequestDetails request={request} actions={
        <Link className="action dark mt-4" href="/request-status" onClick={() => rememberReference(request.reference)}>
          Track request <ArrowRight size={17} aria-hidden="true" />
        </Link>
      } />
    </section>
  );
}

function readFields(form: HTMLFormElement) {
  const data = new FormData(form);
  const field = (name: string) => String(data.get(name) ?? "").trim();
  return {
    name: field("name"), phone: field("phone"), email: field("email"),
    destination: field("destination"), purpose: field("purpose"), notes: field("notes"),
  };
}

type BookingProps = { vehicle: FleetCar; trip: Trip };

export function BookingHeader({ vehicle, trip, onBack }: BookingProps & {
  onBack?: (event: { preventDefault: () => void }) => void;
}) {
  return (
    <div className="mb-7 flex flex-wrap gap-4 items-center justify-between">
      <Link className="text-link" onNavigate={onBack} href={"/vehicles/" + vehicle.id + "?" + tripQuery(trip)}>
        <ArrowLeft size={17} /> Back to {vehicle.brand} {vehicle.model}
      </Link>
      <RentalSteps step={3} />
    </div>
  );
}

export function RequestForm({ vehicle, trip: initialTrip }: BookingProps) {
  const { initial, save, clear } = useRequestDraft();
  const { locations, revision: settingsRevision } = useSettings();
  const pins = useMapDraft();
  const [choices, setTrip] = useState(() => pins.restore(initialTrip));
  // Strip the tab's navigation key before sending the booking to the server.
  const { pinKey, ...trip } = choices;
  const linkTrip = { ...trip, pinKey, pickup: trip.pickup || AIRPORT_ID, return: trip.return || AIRPORT_ID };
  const stops = locations.filter(stop => stop.active !== false && vehicle.pickupLocations.includes(stop.id));
  const pickup = stops.find(stop => stop.id === trip.pickup && isOpen(stop, trip.pickupTime));
  const dropOff = stops.find(stop => stop.id === trip.return && isOpen(stop, trip.returnTime));
  const stopProblem = !trip.pickup || !trip.return ? reselectMessage
    : !pickup || !dropOff ? "Choose open locations or change your search."
    : (trip.pickupPin && pinError(trip.pickupPin, pickup, "pickup")) || (trip.returnPin && pinError(trip.returnPin, dropOff, "drop-off"));
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const version = vehicle.revision + "/" + settingsRevision;
  const [changed, setChanged] = useState<{ version: string; message: string } | null>(null);
  const stale = changed?.version === version;
  const form = useRef<HTMLFormElement>(null);
  const terms = useRef<HTMLDialogElement>(null);
  const [destination, setDestination] = useState(initial?.destination ?? "");
  const [selectedArea, setOutsideSandakan] = useState(initial?.outsideSandakan);
  const outsideRequired = requiresOutside(destination);
  const outsideSandakan = outsideRequired || selectedArea;
  const [review, setReview] = useState<ReturnType<typeof readFields> | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [receipt, setReceipt] = useState<CustomerRequest | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const id = useRef("");
  const quote = estimate(vehicle, trip, [], locations, outsideSandakan);
  const tooShort = outsideSandakan && quote.days < 2;

  function changeStop(next: Trip) {
    const selection = pins.remember(next);
    setTrip(selection);
    const url = new URL(window.location.href);
    if (selection.pinKey) url.searchParams.set("pinned", selection.pinKey);
    else url.searchParams.delete("pinned");
    url.searchParams.set("pickup", next.pickup || AIRPORT_ID);
    url.searchParams.set("return", next.return || AIRPORT_ID);
    window.history.replaceState(null, "", url);
    setError("");
  }

  function saveForSearch(event: { preventDefault: () => void }) {
    if (pending || !form.current) return event.preventDefault();
    save({ ...readFields(form.current), outsideSandakan });
  }

  function refreshEstimate() {
    // An edited stop changes the URL. Refreshing then mounts the form
    // with the new trip key, so carry the same in-memory draft as Change search.
    if (form.current && tripQuery(choices) !== tripQuery(initialTrip)) {
      save({ ...readFields(form.current), outsideSandakan });
    }
    startRefresh(() => router.refresh());
  }

  function reviewRequest(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || refreshing || stale || !!stopProblem || tooShort || outsideSandakan === undefined) return;
    const fields = readFields(event.currentTarget);
    if (fields.name.length < 2) return setError("Enter your full name.");
    if (!validBookingPhone(fields.phone)) {
      return setError("Enter a phone number with 7 to 15 digits.");
    }
    if (fields.destination.length < 2 || fields.purpose.length < 2) {
      return setError("Enter your destination and rental purpose.");
    }
    setError("");
    setAccepted(false);
    setReview(fields);
    terms.current?.showModal();
    terms.current?.scrollTo(0, 0);
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accepted || !review || pending || refreshing || stale || !!stopProblem || tooShort || outsideSandakan === undefined) return;
    setPending(true);
    setChanged(null);
    setError("");
    try {
      // Reuse this key on a retry if the response is lost after the server saves a request.
      id.current ||= crypto.randomUUID();
      const response = await fetch("/api/requests", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestId: id.current, vehicleId: vehicle.id, revision: vehicle.revision, trip, addOnIds: [],
          ...review, outsideSandakan, termsAccepted: true, settingsRevision,
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        if (response.status === 409 && (result.error?.startsWith("This listing changed.") ||
            result.error?.startsWith("Pickup locations or charges changed."))) {
          setChanged({ version, message: result.error });
          return;
        }
        setError(result.error || "Unable to send your request. Please try again.");
        return;
      }
      if (!isReceipt(result)) throw new Error("Invalid receipt");
      clear();
      pins.clear();
      rememberReference(result.reference);
      setReceipt({
        ...result, vehicleName: vehicle.brand + " " + vehicle.model, trip, extras: [], quote,
        pickupLocation: pickupName(trip, locations),
        returnLocation: returnName(trip, locations),
      });
      window.scrollTo({ top: 0, behavior: "instant" });
    } catch {
      setError("We couldn’t verify your submission. Check your connection and try again with the same details.");
    } finally {
      terms.current?.close();
      setPending(false);
    }
  }

  if (receipt) return <>
    <BookingHeader vehicle={vehicle} trip={trip} />
    <ReceiptView request={receipt} />
  </>;

  return (
    <>
      <BookingHeader vehicle={vehicle} trip={linkTrip} onBack={saveForSearch} />
      <form ref={form} method="post" onSubmit={reviewRequest} className="detail-grid request-form">
        <div>
          <h1 className="page-heading">Request a car</h1>
          <p className="mt-3 leading-relaxed text-[var(--muted)]">
            To confirm your booking, staff will ask for your ID card and driving licence via WhatsApp or email.
            Please keep document numbers out of this form.
          </p>
          <fieldset className="request-fields" disabled={pending}>
            <legend>Contact details</legend>
            <label>Full name<input name="name" defaultValue={initial?.name} required minLength={2} maxLength={100} autoComplete="name" /></label>
            <label>Phone number<input type="tel" name="phone" defaultValue={initial?.phone} aria-describedby="phone-help" required maxLength={32} autoComplete="tel" /></label>
            <p id="phone-help" className="-mt-1 text-sm text-[var(--muted)] sm:col-span-2">
              Use your WhatsApp number if possible, or another active number where staff can reach you.
            </p>
            <label className="sm:col-span-2">Email<input type="email" name="email" defaultValue={initial?.email} required maxLength={254} autoComplete="email" /></label>
          </fieldset>
          <fieldset className="request-fields" disabled={pending}>
            <legend>Trip details</legend>
            <StopPicker trip={choices} stop="pickup" places={stops} at={trip.pickupTime} onChange={changeStop} />
            <StopPicker trip={choices} stop="return" places={stops} at={trip.returnTime} onChange={changeStop} />
            {stopProblem && <p className="field-error sm:col-span-2" role="alert">{stopProblem}</p>}
            <label>Destination<input name="destination" value={destination} onChange={event => setDestination(event.target.value)} placeholder="Town or area" required minLength={2} maxLength={120} /></label>
            <label>Rental purpose<input name="purpose" defaultValue={initial?.purpose} placeholder="Holiday, work or family visit" required minLength={2} maxLength={120} /></label>
          </fieldset>
          <fieldset className="mt-5 text-sm" aria-describedby="area-charge" disabled={pending}>
            <legend className="font-bold">Where will you drive?</legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {[false, true].map(outside => (
                <label key={String(outside)} className="flex cursor-pointer items-center gap-3 rounded-xl border border-[#cbd6ce] p-3 font-bold has-disabled:cursor-not-allowed has-disabled:opacity-55 has-checked:border-[#819c38] has-checked:bg-[#f1fad8]">
                  <input type="radio" name="area" disabled={!outside && outsideRequired} value={outside ? "outside" : "sandakan"} required
                    className="size-5 shrink-0 accent-[#102e26]" checked={outsideSandakan === outside}
                    onChange={() => setOutsideSandakan(outside)} />
                  {outside ? "Outside Sandakan" : "Sandakan"}
                </label>
              ))}
            </div>
            {outsideRequired && <p role="status" className="mt-2 text-sm font-bold">Outside Sandakan is selected for this destination.</p>}
            <p id="area-charge" className="mt-3 leading-relaxed text-[var(--muted)]">
              If any part of your trip takes you outside Sandakan, we charge <strong>RM{OUTSIDE_DAILY_FEE} per rental day</strong> for the entire rental. A two-day minimum applies.
            </p>
            {tooShort && <p role="alert" className="field-error">
              Your trip is only one rental day.{" "}
              <Link className="underline" onNavigate={saveForSearch} href={"/vehicles?" + tripQuery(trip)}>
                Change your dates
              </Link> to rent for at least two days.
            </p>}
          </fieldset>
          <div className="request-fields">
            <label className="sm:col-span-2">Notes (optional)
              <textarea name="notes" defaultValue={initial?.notes} disabled={pending} rows={3} maxLength={1000} placeholder="Flight number, meeting point or special requests" />
            </label>
          </div>
        </div>
        <div className="review-side">
          <Summary vehicle={vehicle} trip={choices} outsideSandakan={outsideSandakan} onChangeSearch={saveForSearch} />
          <div className="mt-5 text-sm leading-6 text-[var(--muted)]">
            We’ll use your contact details to follow up on your request. Read the{" "}
            <Link href="/privacy" target="_blank" className="underline">privacy notice</Link> and{" "}
            <Link href="/terms" target="_blank" className="underline">rental terms</Link>.
          </div>
          {error && <p role="alert" className="field-error">{error}</p>}
          {stale ? <>
            <p className="field-error" role="alert">{changed.message}</p>
            <button type="button" className="action lime search-cta w-full mt-5" disabled={refreshing}
              onClick={refreshEstimate}>
              {refreshing ? "Refreshing…" : "Refresh estimate"} <RefreshCw size={18} />
            </button>
          </> : <>
            {changed && <p role="status" className="mt-4 rounded-xl p-4 text-sm bg-[#eff9d8]">
              Your updated estimate is <strong>{formatCurrency(quote.total)}</strong>. Please check the trip and price before sending.
            </p>}
            <button className="action lime search-cta w-full mt-5" type="submit" aria-haspopup="dialog" disabled={pending || refreshing || !!stopProblem || tooShort}>
              Review request <ArrowRight size={18} />
            </button>
          </>}
          <span className="sr-only" aria-live="polite">Estimated total {formatCurrency(quote.total)}</span>
        </div>
      </form>

      <dialog ref={terms} aria-labelledby="review-title" onCancel={event => { if (pending) event.preventDefault(); }}
        className="m-auto max-h-[90dvh] w-[min(92vw,32rem)] overflow-y-auto overscroll-contain rounded-3xl p-5 text-[var(--ink)] shadow-xl backdrop:bg-black/55 sm:p-7">
        <form method="post" onSubmit={submit}>
          <div className="flex items-center justify-between gap-3">
            <h2 id="review-title" className="text-2xl font-extrabold tracking-tight">Review your request</h2>
            <button type="button" className="rounded-full bg-[var(--soft)] p-3" aria-label="Close review"
              disabled={pending} onClick={() => terms.current?.close()}><X size={18} /></button>
          </div>
          <div className="mt-4 space-y-1 rounded-2xl bg-[var(--soft)] p-4 text-sm leading-relaxed">
            <p className="font-extrabold">{vehicle.brand} {vehicle.model} · {review?.destination}</p>
            <dl className="my-3 space-y-2 border-y border-[var(--line)] py-3">
              {tripLines(trip, locations).map((stop, index) => <div key={stop.label} className="grid grid-cols-[4.5rem_1fr] gap-2">
                <dt className="text-[var(--muted)]">{stop.label}</dt>
                <dd className="min-w-0 wrap-anywhere"><strong>{stop.place}</strong><br />{stop.date} · {stop.time}
                  <PickupLink pin={index === 0 ? trip.pickupPin : trip.returnPin} label={stop.label} />
                </dd>
              </div>)}
            </dl>
            {!!quote.pickupFee && <p>Pickup fee · {formatCurrency(quote.pickupFee)}</p>}
            {!!quote.returnFee && <p>Return fee · {formatCurrency(quote.returnFee)}</p>}
            <p className="font-bold">Estimated total {formatCurrency(quote.total)} · Separate deposit {formatCurrency(quote.deposit)}</p>
          </div>
          <div className="mt-5 space-y-3 text-sm leading-relaxed text-[var(--muted)]">
            <p>Staff will verify your documents, availability and final price before confirming your booking. No payment is due now.</p>
            <p>Each 24-hour period you start counts as one rental day. Trips outside Sandakan require at least two days and cost an extra RM{OUTSIDE_DAILY_FEE} per rental day.</p>
            <p>We do not accept cancellations or issue refunds for confirmed bookings within 24 hours of pickup.</p>
            <Link href="/terms" target="_blank" className="inline-block font-bold text-[var(--ink)] underline underline-offset-4">Read full rental terms</Link>
          </div>
          <label className="my-5 flex cursor-pointer items-start gap-3 text-sm font-bold leading-relaxed">
            <input type="checkbox" name="termsAccepted" required checked={accepted} disabled={pending}
              onChange={event => setAccepted(event.target.checked)} className="mt-0.5 size-5 shrink-0 accent-[#102e26]" />
            I agree to the rental terms and cancellation policy
          </label>
          <button type="submit" className="action lime w-full" disabled={!accepted || pending}>
            {pending ? "Sending…" : "Send request"} <ArrowRight size={18} />
          </button>
        </form>
      </dialog>
    </>
  );
}
