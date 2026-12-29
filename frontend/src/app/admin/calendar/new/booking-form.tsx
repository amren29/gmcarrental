"use client";

import { validBookingPhone } from "@/lib/booking-phone";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type FormEvent } from "react";
import { CalendarCheck, CarFront } from "lucide-react";
import { VehiclePhoto } from "@/components/vehicles/vehicle-photo";
import { ADD_ONS } from "@/lib/catalogue";
import { useSettings } from "@/components/site-settings";
import { JourneyFields, pricedJourney, TripFees } from "../journey";
import type { FleetCar } from "@/lib/fleet-fields";
import { tripLines } from "@/lib/format-trip";
import { estimate, malaysiaToday, rentalDays, supportsTrip, validateTrip, type Trip } from "@/lib/rental";
import { formatCurrency } from "@/lib/utils";
import { CarList, TripFields, field, grid, panel } from "./trip-fields";
import { useAvailability } from "./use-availability";

const sources = ["WhatsApp", "Phone", "Walk-in", "Other"];
const expired = "Your session expired. Sign in again in a new tab and retry this booking.";

function CustomerFields() {
  return (
    <section className={panel}>
      <h2 className="mb-5 text-xl font-extrabold tracking-tight">Customer details</h2>
      <div className={grid}>
        <label>Full name<input name="name" required minLength={2} maxLength={100} className={field} /></label>
        <label>Phone number<input name="phone" type="tel" required maxLength={32} className={field} /></label>
        <label>Email (optional)<input name="email" type="email" maxLength={254} className={field} /></label>
        <label>Booking source
          <select name="source" defaultValue="WhatsApp" className={field}>
            {sources.map(source => <option key={source}>{source}</option>)}
          </select>
        </label>
        <label className="sm:col-span-2">Notes (optional)
          <textarea name="notes" rows={3} maxLength={1000} className="mt-2 block w-full rounded-xl border border-[#becdc6] p-3 text-base font-medium"
            placeholder="Flight number, pickup instructions or other arrangements" />
        </label>
      </div>
    </section>
  );
}

function Extras({ selected, change, days }: { selected: string[]; change: (ids: string[]) => void; days: number }) {
  return (
    <section className={panel}>
      <h2 className="text-xl font-extrabold tracking-tight">Extras</h2>
      <p className="mt-1 mb-4 text-sm text-[#52695f]">Optional. Extras are charged for each rental day.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {ADD_ONS.map(item => (
          <label key={item.id} className="flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border border-[#dce5df] px-3 py-2 text-sm font-bold has-checked:border-[#819c8e] has-checked:bg-[#f5faf2]">
            <input type="checkbox" aria-label={item.name} checked={selected.includes(item.id)} className="size-4 shrink-0 accent-[#102e26]"
              onChange={e => change(e.target.checked ? [...selected, item.id] : selected.filter(id => id !== item.id))} />
            <span>{item.name}<span className="block text-xs font-medium text-[#52695f]">{formatCurrency(item.pricePerDay)} / day</span></span>
            {days > 0 && <span className="ml-auto shrink-0">{formatCurrency(item.pricePerDay * days)}</span>}
          </label>
        ))}
      </div>
    </section>
  );
}

type Props = { canReduce: boolean; initial: Trip; fleet: FleetCar[]; preselected: string; now: number; missingCar: boolean; checking: boolean };

export function BookingForm({ canReduce, initial, fleet, preselected, now, missingCar, checking }: Props) {
  const router = useRouter();
  const [reloading, startTransition] = useTransition();
  const { locations, revision } = useSettings();
  const [trip, setTrip] = useState(initial);
  const [enteredJourney, setJourney] = useState({ destination: "", purpose: "", outsideSandakan: false });
  const journey = pricedJourney(enteredJourney);
  const shortTrip = journey.outsideSandakan && rentalDays(trip) < 2;
  const [selectedId, setSelectedId] = useState(preselected);
  // Keep the customer fields mounted while an edited trip is being rechecked.
  const showBooking = !checking || !!selectedId;
  const [extras, setExtras] = useState<string[]>([]);
  const [rental, setRental] = useState("");
  const [deposit, setDeposit] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const requestId = useRef("");
  const availability = useAvailability(trip, now);
  const ready = availability.ready && !reloading;
  const cars = ready ? fleet.filter(car => supportsTrip(car, trip) && !availability.unavailable.includes(car.id)) : [];
  const car = cars.find(item => item.id === selectedId);
  const quote = car && estimate(car, trip, extras, locations, journey.outsideSandakan);
  const amount = rental === "" ? quote?.rental : Number(rental);
  const securityDeposit = deposit === "" ? quote?.deposit : Number(deposit);

  function choose(id: string) {
    setSelectedId(id);
    setRental("");
    setDeposit("");
  }

  function refresh() {
    availability.refresh();
    startTransition(() => router.refresh());
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !car || shortTrip) return;
    const invalid = validateTrip(trip, new Date(), false, locations);
    if (invalid) return setMessage(invalid);
    const data = new FormData(event.currentTarget);
    const text = (key: string) => String(data.get(key) ?? "").trim();
    const name = text("name");
    const phone = text("phone");
    if (name.length < 2) return setMessage("Enter the customer’s full name.");
    if (!validBookingPhone(phone)) {
      return setMessage("Enter a phone number with 7 to 15 digits.");
    }

    setSaving(true);
    setMessage("");
    try {
      // A retry after a lost response must resolve to the original booking.
      requestId.current ||= crypto.randomUUID();
      const response = await fetch("/admin/calendar/save", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestId: requestId.current, vehicleId: car.id, revision: car.revision,
          name, phone, email: text("email"), notes: text("notes"), source: text("source"), trip, addOnIds: extras,
          destination: journey.destination.trim() || undefined, purpose: journey.purpose.trim() || undefined,
          outsideSandakan: journey.outsideSandakan, settingsRevision: revision,
          rentalOverride: rental === "" ? undefined : Number(rental),
          depositOverride: deposit === "" ? undefined : Number(deposit),
        }),
      });
      if (response.status === 401 || response.redirected) {
        setMessage(expired);
      } else {
        const result = await response.json();
        if (response.ok && result?.status === "confirmed" && /^GM-[A-F0-9]{12}$/.test(result.reference)) {
          router.push("/admin/bookings?notice=manual&reference=" + result.reference);
          return;
        }
        setMessage(typeof result?.error === "string" ? result.error : "Couldn’t verify this booking. Check the calendar before retrying.");
        if (response.status === 409) refresh();
      }
    } catch {
      setMessage("Couldn’t verify this booking. Check the calendar before retrying.");
    }
    setSaving(false);
  }

  return (
    <form method="post" autoComplete="off" onSubmit={submit} onChange={() => setMessage("")}
      className={showBooking ? "grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]" : ""}>
      <fieldset disabled={saving} className={"grid min-w-0 gap-5" + (showBooking ? "" : " lg:grid-cols-2 lg:items-start")}>
        <TripFields today={malaysiaToday(new Date(now))} trip={trip} change={next => {
          setTrip(next);
          availability.refresh();
        }} />
        <CarList cars={cars} trip={trip} selected={selectedId} choose={choose} ready={ready}
          refresh={refresh} error={availability.error} missingCar={missingCar} />
        {showBooking && <>
          {checking && <p role="status" className="sr-only">Continue with customer details and booking summary below.</p>}
          <section className={panel}>
            <h2 className="mb-4 text-xl font-extrabold tracking-tight">Travel plans</h2>
            <JourneyFields value={enteredJourney} change={setJourney} days={rentalDays(trip)} />
          </section>
          <CustomerFields />
          <Extras selected={extras} change={setExtras} days={rentalDays(trip)} />
        </>}
      </fieldset>

      {showBooking && <aside className={panel + " booking-review"}>
        <h2 className="text-xl font-extrabold tracking-tight">Booking summary</h2>
        {car && quote && amount !== undefined && securityDeposit !== undefined ? (
          <>
            <div className="mt-4 flex items-center gap-4 rounded-xl bg-[#f4f7f5] p-3">
              <div className="h-14 w-24 shrink-0"><VehiclePhoto vehicle={car} /></div>
              <div className="text-base font-extrabold wrap-anywhere">{car.brand} {car.model}
                <p className="mt-1 text-xs font-semibold text-[#52695f]">{car.id.toUpperCase()} · {quote.days} {quote.days === 1 ? "day" : "days"}</p>
              </div>
            </div>
            <dl>{tripLines(trip, locations).map(stop => <div className="stop" key={stop.label}>
              <dt>{stop.label}</dt><dd className="min-w-0 wrap-anywhere">{stop.date} · {stop.time}<br />{stop.place}</dd>
            </div>)}</dl>
            <fieldset disabled={saving} className="border-t border-[#e5ece7] pt-4 text-sm font-bold">
              <div className="grid min-w-0 grid-cols-2 gap-3">
                <label className="min-w-0">Agreed rental (RM)
                  <input type="number" min={canReduce ? 0 : quote.rental} max={9999999} step={1} inputMode="numeric" value={rental}
                    placeholder={String(quote.rental)} className={field} onChange={e => setRental(e.target.value)} />
                </label>
                <label className="min-w-0">Deposit (RM)
                  <input type="number" min={canReduce ? 0 : quote.deposit} max={999999} step={1} inputMode="numeric" value={deposit}
                    placeholder={String(quote.deposit)} className={field} onChange={e => setDeposit(e.target.value)} />
                </label>
              </div>
              <p className="mt-2 text-xs font-medium leading-5 text-[#52695f]">
                Enter the rental price before fees and extras. Leave blank for listed rates.
                {!canReduce && " Only the Super Admin can reduce these amounts."}
              </p>
            </fieldset>
            <dl aria-live="polite" className="totals tabular-nums">
              <div><dt>Rental</dt><dd>{formatCurrency(amount)}</dd></div>
              <div><dt>Extras</dt><dd>{formatCurrency(quote.extras)}</dd></div>
              <TripFees quote={quote} />
              <div className="total"><dt>Total</dt><dd>{formatCurrency(amount + quote.total - quote.rental)}</dd></div>
              <div><dt>Separate deposit</dt><dd>{formatCurrency(securityDeposit)}</dd></div>
            </dl>
          </>
        ) : (
          <div className="mt-4 rounded-xl bg-[#f4f7f5] p-5 text-sm text-[#52695f]">
            <CarFront size={28} className="mb-3" aria-hidden="true" />
            {ready ? "Select an available car to see the rental amount and deposit." : "Check trip details and availability to continue."}
          </div>
        )}
        <p className="mt-5 text-sm leading-relaxed text-[#52695f]">
          Confirming reserves the car now. No message or payment is sent.
        </p>
        {message && <p role="alert" className="field-error">{message}</p>}
        <button type="submit" className="action lime mt-5 w-full" disabled={!car || saving || shortTrip}>
          <CalendarCheck size={17} aria-hidden="true" />{saving ? "Confirming…" : "Confirm booking"}
        </button>
        <Link href="/admin/calendar" className="mt-2 block py-3 text-center text-sm font-bold hover:underline">Cancel</Link>
      </aside>}
    </form>
  );
}
