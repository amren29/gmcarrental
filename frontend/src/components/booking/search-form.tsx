"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, ChevronDown, Clock3, MapPin, Plane, Search, Timer } from "lucide-react";
import { LocationOptions } from "./location-options";
import { useSettings } from "@/components/site-settings";
import { dayLabel, timeLabel, locationName } from "@/lib/format-trip";
import { TIME_SLOTS as slots, locationFees, tripQuery, validateTrip, rentalDays, malaysiaToday, isOpen, movePickup, type Trip } from "@/lib/rental";

function PlaceField({ pickup = false, value, change }: { pickup?: boolean; value: string; change: (id: string) => void }) {
  const { locations } = useSettings();
  const hoursId = useId();
  const label = pickup ? "Pick-up location" : "Drop-off location";
  const selected = locations.find(p => p.id === value);
  const Icon = selected?.type === "airport" ? Plane : MapPin;
  return (
    <label className="rental-field">
      <span>{label}</span>
      <span className="rental-value" aria-hidden="true"><Icon /><b>{locationName(value, locations)}</b><ChevronDown /></span>
      {selected && <span id={hoursId} className="stop-hours">Open {selected.operatingHours}</span>}
      <select aria-label={label} aria-describedby={selected ? hoursId : undefined} className="overlay-input"
        value={value} onChange={event => change(event.target.value)}>
        <option value="" disabled>Select a location</option>
        <LocationOptions places={locations} pickup={pickup} />
      </select>
    </label>
  );
}

function DateField({ label, place, min, date, time, onDate, onTime, earliest }: {
  label: string; place: string; min: string; date: string; time: string; earliest?: string;
  onDate: (v: string) => void; onTime: (v: string) => void;
}) {
  const { locations } = useSettings();
  const location = locations.find(item => item.id === place);
  return (
    <div className="date-pair">
      <label className="rental-field">
        <span>{label} date</span>
        <span className="rental-value"><CalendarDays /><b>{dayLabel(date)}</b><ChevronDown /></span>
        <input className="overlay-input" type="date" aria-label={label + " date"} value={date}
          onClick={event => { try { event.currentTarget.showPicker?.(); } catch { /* Native date editing stays available. */ } }}
          min={min} max="9999-12-31" onChange={event => onDate(event.target.value)} />
      </label>
      <label className="rental-field">
        <span>Time</span>
        <span className="rental-value" aria-hidden="true"><Clock3 /><b>{timeLabel(time)}</b><ChevronDown /></span>
        <select className="overlay-input time-options" aria-label={label + " time"} value={time} onChange={event => onTime(event.target.value)}>
          {!slots.includes(time) && <option value={time}>{timeLabel(time)}</option>}
          {slots.map(t => <option key={t} value={t} disabled={!!((location && !isOpen(location, t)) || (earliest && t <= earliest))}>{timeLabel(t)}</option>)}
        </select>
      </label>
    </div>
  );
}

export function SearchForm({ initial, today, target = "/vehicles", action = "Search cars", onTripChange, layout = "bar" }: {
  initial: Trip; today?: string; target?: string; action?: string; onTripChange?: (trip: Trip) => void;
  layout?: "hero" | "bar";
}) {
  const [trip, setTrip] = useState(initial);
  const [different, setDifferent] = useState(initial.pickup !== initial.return);
  const [message, setMessage] = useState("");
  const [loading, start] = useTransition();
  const router = useRouter();
  const { locations } = useSettings();
  const { pickupFee, returnFee } = locationFees(trip, locations);
  const days = rentalDays(trip);
  const min = today ?? malaysiaToday();

  function change(update: Partial<Trip>) {
    setMessage("");
    const next = update.pickupDate ? movePickup(trip, update.pickupDate) : { ...trip, ...update };
    setTrip(next);
    onTripChange?.(next);
  }

  return (
    <form className={layout === "hero" ? "search-box" : "search-box trip-bar"} aria-label="Find a rental car" noValidate onSubmit={event => {
      event.preventDefault();
      const error = validateTrip(trip, new Date(), false, locations);
      if (error) { setMessage(error); return; }
      start(() => router.push(target + (target.includes("?") ? "&" : "?") + tripQuery(trip)));
    }}>
      <div className="pick-up">
        <PlaceField pickup value={trip.pickup}
          change={pickup => change(different ? { pickup } : { pickup, return: pickup })} />
      </div>
      <label className="one-way">
        <input className="check-input" type="checkbox" checked={different} onChange={event => {
          setDifferent(event.target.checked);
          change({ return: event.target.checked ? "" : trip.pickup });
        }} />
        Return to a different location
      </label>
      {different && <div className="drop-off">
        <PlaceField value={trip.return} change={id => change({ return: id })} />
      </div>}
      <DateField label="Pick-up" place={trip.pickup} min={min} date={trip.pickupDate} time={trip.pickupTime}
        onDate={pickupDate => change({ pickupDate })} onTime={pickupTime => change({ pickupTime })} />
      <DateField label="Drop-off" place={trip.return} min={trip.pickupDate || min} date={trip.returnDate} time={trip.returnTime}
        earliest={trip.pickupDate === trip.returnDate ? trip.pickupTime : undefined}
        onDate={returnDate => change({ returnDate })} onTime={returnTime => change({ returnTime })} />
      <div className="duration" aria-live="polite">{days > 0 && <><Timer size={17} />{days} rental {days === 1 ? "day" : "days"}</>}</div>
      <button type="submit" disabled={loading} className="action lime search-cta">
        <Search size={19} strokeWidth={2.4} />{loading ? "Checking…" : action}
      </button>
      {(pickupFee > 0 || returnFee > 0 || different || message) && (
        <div style={{ gridArea: "error" }} aria-live="polite">
          {trip.return && (pickupFee || returnFee || different) ? <p className="mt-3 text-sm font-semibold text-[#435f54]">
            {pickupFee || returnFee ? "Pickup RM " + pickupFee + " · Return RM " + returnFee + " · Included in the estimate" : "No extra fee for these locations."}
          </p> : different && <p className="mt-3 text-sm font-semibold text-[#435f54]">Choose a return point to check any location fees.</p>}
          {message && <p className="field-error" role="alert">{message}</p>}
        </div>
      )}
    </form>
  );
}
