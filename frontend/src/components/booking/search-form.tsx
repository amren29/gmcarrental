"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, ChevronDown, Clock3, MapPin, MapPinned, Plane, Search, Timer } from "lucide-react";
import { MapDialog } from "./stop-picker";
import { useMapDraft } from "./map-draft";
import { AIRPORT_ID, formatDistance, type PickupPin } from "@/lib/airport-pickup";
import { LocationOptions } from "./location-options";
import { useSettings } from "@/components/site-settings";
import { dayLabel, timeLabel, locationName } from "@/lib/format-trip";
import { TIME_SLOTS as slots, locationFees, tripQuery, validateTrip, rentalDays, malaysiaToday, isOpen, movePickup, type Trip } from "@/lib/rental";

function PlaceField({ pickup = false, value, change, pin }: {
  pickup?: boolean; value: string; change: (id: string, pin?: PickupPin) => void; pin?: PickupPin;
}) {
  const [open, setOpen] = useState(false);
  const { locations } = useSettings();
  const hoursId = useId();
  const label = pickup ? "Pick-up location" : "Drop-off location";
  const selected = locations.find(p => p.id === value);
  const Icon = !pin && selected?.type === "airport" ? Plane : MapPin;
  const airport = locations.find(item => item.id === AIRPORT_ID && item.type === "airport");
  const stop = pickup ? "pick-up" : "drop-off";
  return (
    <div className="relative min-w-0">
      {airport && <button type="button" aria-label={(pin ? "Edit " : "Choose ") + stop + " on map"}
        aria-haspopup="dialog" onClick={() => setOpen(true)}
        className="absolute -top-2 right-0 z-1 inline-flex h-8 items-center gap-1 rounded-md bg-white px-1 text-xs font-extrabold text-[#176146] hover:underline">
        <MapPinned size={14} aria-hidden="true" />{pin ? "Edit pin" : "Choose on map"}
      </button>}
      {airport && open && <MapDialog airport={airport} label={pickup ? "Pick-up" : "Drop-off"}
        initial={pin} apply={point => change(AIRPORT_ID, point)} close={() => setOpen(false)} />}
      <label className="rental-field">
        <span>{label}</span>
        <span className="rental-value" aria-hidden="true"><Icon /><b>{pin?.label ?? locationName(value, locations)}</b><ChevronDown /></span>
        {selected && <span id={hoursId} className="stop-hours">{pin ? formatDistance(pin) + " from Sandakan Airport" : "Open " + selected.operatingHours}</span>}
        <select aria-label={label} name={pickup ? "pickup" : "return"} required aria-describedby={selected ? hoursId : undefined} className="overlay-input"
          value={pin ? "map" : value} onChange={event => change(event.target.value)}>
          <option value="" disabled>Select a location</option>
          {pin && <option value="map" disabled>Pin · {pin.label}</option>}
          <LocationOptions places={locations} pickup={pickup} />
        </select>
      </label>
    </div>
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
  const { remember } = useMapDraft();
  const [trip, setTrip] = useState(initial);
  const [followPickup, setFollowPickup] = useState(initial.pickup === initial.return && !initial.pickupPin && !initial.returnPin);
  const different = trip.pickup !== trip.return || !!trip.pickupPin || !!trip.returnPin;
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
    const selection = layout === "hero" ? remember(next) : next;
    setTrip(selection);
    onTripChange?.(selection);
  }

  return (
    <form className={layout === "hero" ? "search-box" : "search-box trip-bar"} aria-label="Find a rental car" noValidate onSubmit={event => {
      event.preventDefault();
      const error = validateTrip(trip, new Date(), false, locations);
      if (error) { setMessage(error); return; }
      const selection = remember(trip);
      start(() => router.push(target + (target.includes("?") ? "&" : "?") + tripQuery(selection)));
    }}>
      <div className="pick-up">
        <PlaceField pickup value={trip.pickup} pin={trip.pickupPin} change={(pickup, pickupPin) => {
          if (pickupPin) setFollowPickup(false);
          change({ pickup, pickupPin, ...(followPickup && !pickupPin && { return: pickup }) });
        }} />
      </div>
      <div className="drop-off">
        <PlaceField value={trip.return} pin={trip.returnPin} change={(id, returnPin) => {
          setFollowPickup(!returnPin && !trip.pickupPin && id === trip.pickup);
          change({ return: id, returnPin });
        }} />
      </div>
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
          {trip.pickupPin && !trip.returnPin && <button type="button"
            className="mt-2 min-h-9 text-sm font-bold text-[#176146] underline underline-offset-4"
            onClick={() => change({ return: AIRPORT_ID, returnPin: trip.pickupPin })}>
            Use pick-up pin for drop-off
          </button>}
          {message && <p className="field-error" role="alert">{message}</p>}
        </div>
      )}
    </form>
  );
}
