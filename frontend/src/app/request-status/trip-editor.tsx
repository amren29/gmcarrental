"use client";

import { StopPicker } from "@/components/booking/stop-picker";
import { PickupLink } from "@/components/booking/pickup-link";
import { samePickupPin } from "@/lib/airport-pickup";
import { requiresOutside } from "@/lib/travel-area";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowRight, Check, Pencil } from "lucide-react";
import type { TripOptions, TripReview } from "@/lib/customer-trip";
import { dayLabel, timeLabel } from "@/lib/format-trip";
import { malaysiaToday, movePickup, OUTSIDE_DAILY_FEE, rentalDays, validateTrip } from "@/lib/rental";
import { formatCurrency } from "@/lib/utils";
import { isCustomerRequest, isReceipt, type CustomerRequest } from "./request-details";

const field = "mt-1.5 block h-12 w-full min-w-0 max-w-full rounded-xl border border-[var(--line)] bg-white px-3 text-base font-medium";

export function isTripOptions(value: unknown): value is TripOptions {
  if (!isReceipt(value)) return false;
  const data = value as Partial<TripOptions>;
  return (data.status === "pending" || data.status === "confirmed")
    && typeof data.version === "string" && typeof data.outsideSandakan === "boolean"
    && [data.vehicleId, data.destination, data.trip?.pickup, data.trip?.return, data.trip?.pickupDate,
      data.trip?.returnDate, data.trip?.pickupTime, data.trip?.returnTime].every(item => typeof item === "string")
    && Array.isArray(data.cars) && data.cars.every(car => typeof car?.name === "string" && Array.isArray(car?.pickupLocations))
    && Array.isArray(data.locations) && data.locations.every(place => typeof place?.name === "string" && typeof place.operatingHours === "string");
}

function isReview(data: Partial<TripReview> | null): data is TripReview {
  return !!data && [data.vehicleName, data.pickupLocation, data.returnLocation, data.reviewId].every(item => typeof item === "string")
    && [data.quote?.days, data.quote?.rental, data.quote?.total, data.quote?.deposit, data.quote?.extras].every(Number.isFinite);
}

type Props = {
  options: TripOptions;
  phone: string;
  onClose: () => void;
  onSaved: (result: CustomerRequest) => void;
};

export function TripEditor({ options, phone, onClose, onSaved }: Props) {
  const { reference, version, cars, locations } = options;
  const confirmed = options.status === "confirmed";
  const [vehicleId, chooseVehicle] = useState(options.vehicleId);
  const [trip, setTrip] = useState(options.trip);
  const [destination, setDestination] = useState(options.destination);
  const [selectedArea, setOutside] = useState(options.outsideSandakan);
  const outsideRequired = requiresOutside(destination);
  const outsideSandakan = outsideRequired || selectedArea;
  const [review, setReview] = useState<TripReview | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const controller = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const available = cars.find(car => car.id === vehicleId);
  const places = locations.filter(place => available?.pickupLocations.includes(place.id));
  const days = rentalDays(trip);
  const short = outsideSandakan && days === 1;
  const today = malaysiaToday();
  const originalPickup = trip.pickup === options.trip.pickup && samePickupPin(trip.pickupPin, options.trip.pickupPin);
  const originalReturn = trip.return === options.trip.return && samePickupPin(trip.returnPin, options.trip.returnPin);

  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: "start" });
  }, [review]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (controller.current || (review && !accepted)) return;
    const invalid = validateTrip({
      ...trip,
      pickupPin: originalPickup ? undefined : trip.pickupPin,
      returnPin: originalReturn ? undefined : trip.returnPin,
    }, new Date(), false, places);
    if (invalid) return setError(invalid);
    if (short) return setError("Choose at least two rental days for travel outside Sandakan.");
    if (destination.trim().length < 2) return setError("Enter your destination.");
    const request = new AbortController();
    controller.current = request;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/requests/edit", {
        method: "POST", signal: request.signal, cache: "no-store", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reference, phone, version, vehicleId, trip, destination: destination.trim(), outsideSandakan,
          ...(review ? { action: "save", reviewId: review.reviewId, termsAccepted: true } : { action: "review" }),
        }),
      });
      const result = await response.json();
      if (request.signal.aborted) return;
      if (!response.ok) {
        if (review && response.status === 409) {
          setAccepted(false);
          setReview(null);
        }
        return setError(typeof result?.error === "string" ? result.error : "Please check your trip and try again.");
      }
      if (review) {
        if (!isCustomerRequest(result) || result.reference !== reference) {
          return setError("We couldn’t verify the changes. Close the editor and check your request.");
        }
        onSaved(result);
      } else if (isReview(result)) {
        setAccepted(false);
        setReview(result);
      } else setError("We couldn’t check the updated price. Please try again.");
    } catch {
      if (!request.signal.aborted) setError(review
        ? "We couldn’t verify the changes. Close the editor and check your request before retrying."
        : "Check your connection and try again.");
    } finally {
      controller.current = null;
      setBusy(false);
    }
  }

  return (
    <form method="post" autoComplete="off" onSubmit={submit} onChange={() => setError("")}
      className="mt-6 min-w-0 rounded-[20px] border border-[var(--line)] bg-white p-5 text-sm print:hidden sm:p-7">
      <h2 ref={heading} tabIndex={-1} className="scroll-mt-5 text-xl font-extrabold tracking-tight outline-none">
        {review ? "Review your changes" : "Edit your trip"}
      </h2>
      <p className="mt-1 font-mono font-bold text-[var(--muted)]">{reference}</p>
      <p className="mt-3 leading-relaxed">{confirmed
        ? "Your original booking stays confirmed until the rental team approves your changes."
        : "Your request will keep this reference. The rental team still needs to confirm your car."}</p>
      <fieldset disabled={busy} className="mt-5 grid min-w-0 gap-4 font-bold">
        {!review ? <>
          <label>Car
            <select aria-label="Car" className={field} required value={available?.id ?? ""} onChange={event => chooseVehicle(event.target.value)}>
              <option value="" disabled>Choose a car</option>
              {cars.map(car => <option key={car.id} value={car.id}>{car.name}</option>)}
            </select>
          </label>
          {(["pickup", "return"] as const).map(key => {
            const label = key === "pickup" ? "Pick-up" : "Drop-off";
            const place = places.find(item => item.id === trip[key]);
            const date = key === "pickup" ? "pickupDate" : "returnDate";
            const time = key === "pickup" ? "pickupTime" : "returnTime";
            return <div key={key} className="grid min-w-0 gap-3 border-t border-[var(--line)] pt-4">
              <StopPicker trip={trip} stop={key} places={places} onChange={setTrip}
                saved={key === "pickup" ? originalPickup : originalReturn} />
              <div className="grid min-w-0 gap-3 min-[440px]:grid-cols-[1.2fr_1fr]">
                <label className="min-w-0">{label} date
                  <input className={field} type="date" value={trip[date]} required max="9999-12-31"
                    min={key === "pickup" ? today : trip.pickupDate || today}
                    onChange={event => setTrip(key === "pickup" ? movePickup(trip, event.target.value)
                      : { ...trip, returnDate: event.target.value })} />
                </label>
                <label className="min-w-0">{label} time
                  <input className={field} type="time" value={trip[time]} required
                    onChange={event => setTrip({ ...trip, [time]: event.target.value })} />
                </label>
              </div>
              {place && <p className="text-xs font-medium text-[var(--muted)]">Open {place.operatingHours} · Sabah time</p>}
            </div>;
          })}
          <label className="border-t border-[var(--line)] pt-4">Destination
            <input className={field} value={destination} required minLength={2} maxLength={120}
              placeholder="Town or area" onChange={event => setDestination(event.target.value)} />
          </label>
          <fieldset className="grid min-w-0 gap-2 min-[490px]:grid-cols-2">
            <legend className="mb-2">Where will you drive?</legend>
            {[false, true].map(outside => <label key={String(outside)}
              className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-[var(--line)] px-3 has-disabled:cursor-not-allowed has-disabled:opacity-55 has-checked:border-[#819c38] has-checked:bg-[#f1fad8]">
              <input type="radio" className="size-4 accent-[#102e26]" name="area"
                disabled={!outside && outsideRequired} checked={outsideSandakan === outside} onChange={() => setOutside(outside)} />
              {outside ? "Outside Sandakan" : "Sandakan"}
            </label>)}
          </fieldset>
          {outsideRequired && <p role="status" className="mt-2 text-sm font-bold">Outside Sandakan is selected for this destination.</p>}
          <p className="text-sm font-medium leading-relaxed text-[var(--muted)]">
            Travel outside Sandakan costs RM{OUTSIDE_DAILY_FEE} extra per rental day, with a two-day minimum.
          </p>
          {short && <p role="alert" className="text-[#a73326]">Choose at least two rental days for this destination.</p>}
        </> : <>
          <div className="rounded-2xl bg-[var(--soft)] p-4 leading-relaxed wrap-anywhere">
            <p className="text-base font-extrabold">{review.vehicleName}</p>
            <p className="font-medium">{destination.trim()} · {outsideSandakan ? "Outside Sandakan" : "Sandakan"}</p>
            <p className="mt-3">Pick-up · {review.pickupLocation}</p>
            <PickupLink pin={trip.pickupPin} label="Pick-up" />
            <p className="font-medium">{dayLabel(trip.pickupDate)} · {timeLabel(trip.pickupTime)}</p>
            <p className="mt-2">Drop-off · {review.returnLocation}</p>
            <PickupLink pin={trip.returnPin} label="Drop-off" />
            <p className="font-medium">{dayLabel(trip.returnDate)} · {timeLabel(trip.returnTime)}</p>
          </div>
          <dl className="totals mt-0! pt-0! border-0!">
            <div><dt>Rental · {days} {days === 1 ? "day" : "days"}</dt><dd>{formatCurrency(review.quote.rental)}</dd></div>
            {!!review.quote.extras && <div><dt>Extras</dt><dd>{formatCurrency(review.quote.extras)}</dd></div>}
            {!!review.quote.pickupFee && <div><dt>Pickup fee</dt><dd>{formatCurrency(review.quote.pickupFee)}</dd></div>}
            {!!review.quote.returnFee && <div><dt>Return fee</dt><dd>{formatCurrency(review.quote.returnFee)}</dd></div>}
            {!!review.quote.outsideFee && <div><dt>Outside Sandakan</dt><dd>{formatCurrency(review.quote.outsideFee)}</dd></div>}
            <div className="total flex-wrap gap-2"><dt>Estimated total</dt><dd>{formatCurrency(review.quote.total)}</dd></div>
            <div><dt>Separate deposit</dt><dd>{formatCurrency(review.quote.deposit)}</dd></div>
          </dl>
          <button className="text-link min-h-11 justify-self-start" type="button" onClick={() => { setReview(null); setError(""); }}>
            <Pencil size={15} />Back to editing
          </button>
          <div className="border-t border-[var(--line)] pt-4">
            <Link href="/terms" target="_blank" className="underline underline-offset-4">Read rental terms</Link>
            <label className="mt-3 flex cursor-pointer items-start gap-3 leading-relaxed">
              <input className="mt-0.5 size-5 shrink-0 accent-[#102e26]" type="checkbox" required checked={accepted}
                onChange={event => setAccepted(event.target.checked)} />
              I agree to the rental terms and cancellation policy
            </label>
          </div>
        </>}
        {error && <p className="field-error" role="alert">{error}</p>}
        <button className="action lime w-full" type="submit" disabled={busy || short || (!!review && !accepted)}>
          {busy ? review ? "Submitting…" : "Checking…" : review ? confirmed ? "Request changes" : "Save changes" : "Review changes"}
          {review ? <Check size={16} /> : <ArrowRight size={16} />}
        </button>
        <button type="button" className="min-h-11 underline underline-offset-4" onClick={onClose}>Cancel editing</button>
      </fieldset>
    </form>
  );
}
