"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, ChevronDown, MapPin, Search } from "lucide-react";
import { LOCATIONS } from "@/lib/catalogue";
import { dayLabel, timeLabel, locationName } from "@/lib/format-trip";
import { tripQuery, validateTrip, rentalDays, malaysiaToday, isOpen, type Trip } from "@/lib/rental";

const slots = Array.from({ length: 35 }, (_, index) =>
  String(6 + Math.floor(index / 2)).padStart(2, "0") + (index % 2 ? ":30" : ":00"));

function PlaceField({ label, value, change }: { label: string; value: string; change: (id: string) => void }) {
  return (
    <label className="trip-field place-field">
      <span className="trip-label"><MapPin size={18} />{label}</span>
      <span className="trip-value"><span className="truncate">{locationName(value)}</span><ChevronDown size={15} /></span>
      <select aria-label={label} className="overlay-input" value={value} onChange={event => change(event.target.value)}>
        <option value="" disabled>Select a location</option>
        {LOCATIONS.map(place => <option key={place.id} value={place.id}>{place.name}</option>)}
      </select>
    </label>
  );
}

function DateField({ label, place, min, date, time, onDate, onTime }: {
  label: string; place: string; min: string; date: string; time: string;
  onDate: (v: string) => void; onTime: (v: string) => void;
}) {
  const location = LOCATIONS.find(item => item.id === place);
  return (
    <div className="trip-field">
      <label className="trip-label">
        <CalendarDays size={18} />{label + " date & time"}
        <input className="overlay-input" type="date" aria-label={label + " date"} value={date}
          onClick={event => {
            try { event.currentTarget.showPicker?.(); } catch { /* use native focus */ }
          }}
          min={min} onChange={event => onDate(event.target.value)} />
      </label>
      <div className="trip-value">
        <span>{dayLabel(date)}</span>
        <label className="time-choice">
          {timeLabel(time)}<ChevronDown size={14} />
          <select className="overlay-input" aria-label={label + " time"} value={time} onChange={event => onTime(event.target.value)}>
            {!slots.includes(time) && <option value={time}>{timeLabel(time)}</option>}
            {slots.map(t => <option key={t} value={t} disabled={location && !isOpen(location, t)}>{timeLabel(t)}</option>)}
          </select>
        </label>
      </div>
    </div>
  );
}

export function SearchForm({ initial, today, target = "/vehicles", action = "Search cars" }: {
  initial: Trip; today?: string; target?: string; action?: string;
}) {
  const [trip, setTrip] = useState(initial);
  const [different, setDifferent] = useState(initial.pickup !== initial.return);
  const [message, setMessage] = useState("");
  const [loading, start] = useTransition();
  const router = useRouter();
  const days = rentalDays(trip);
  const min = today ?? malaysiaToday();

  function change(update: Partial<Trip>) {
    setMessage("");
    setTrip(prev => {
      const next = { ...prev, ...update };
      if (update.pickupDate && update.pickupDate > prev.returnDate) {
        const end = new Date(update.pickupDate + "T00:00:00Z");
        end.setUTCDate(end.getUTCDate() + Math.max(1, days));
        next.returnDate = end.toISOString().slice(0, 10);
      }
      return next;
    });
  }

  return (
    <form className="search-box" noValidate onSubmit={event => {
      event.preventDefault();
      const error = validateTrip(trip);
      if (error) { setMessage(error); return; }
      start(() => router.push(target + (target.includes("?") ? "&" : "?") + tripQuery(trip)));
    }}>
      <div className="search-fields">
        <PlaceField label="Pick-up location" value={trip.pickup}
          change={pickup => change(different ? { pickup } : { pickup, return: pickup })} />
        <DateField label="Pick-up" place={trip.pickup} min={min} date={trip.pickupDate} time={trip.pickupTime}
          onDate={pickupDate => change({ pickupDate })} onTime={pickupTime => change({ pickupTime })} />
        <DateField label="Drop-off" place={trip.return} min={trip.pickupDate || min} date={trip.returnDate} time={trip.returnTime}
          onDate={returnDate => change({ returnDate })} onTime={returnTime => change({ returnTime })} />
        <button type="submit" disabled={loading} className="action lime search-cta">
          <Search size={20} strokeWidth={2.3} />{loading ? "Checking…" : action}
        </button>
      </div>
      <div className="search-options">
        <label className="flex cursor-pointer items-center gap-2">
          <input type="checkbox" checked={different} onChange={event => {
            setDifferent(event.target.checked);
            change({ return: event.target.checked ? "" : trip.pickup });
          }} />
          Return to a different location
        </label>
        {days > 0 && <span className="hidden sm:block">{days} rental {days === 1 ? "day" : "days"}</span>}
      </div>
      {different && <div className="return-field">
        <PlaceField label="Drop-off location" value={trip.return} change={id => change({ return: id })} />
      </div>}
      {message && <p className="field-error" role="alert">{message}</p>}
    </form>
  );
}
