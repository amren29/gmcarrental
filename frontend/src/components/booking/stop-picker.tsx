"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, LocateFixed, MapPinned, MapPin, X } from "lucide-react";
import type { Location } from "@/types";
import {
  AIRPORT_ID, feeForPoint, formatDistance, localPoint, locationPoint, parseCoordinates, pinError,
  samePickupPin, type GeoPoint, type PickupPin,
} from "@/lib/airport-pickup";
import { isOpen, type Trip } from "@/lib/rental";
import { formatCurrency } from "@/lib/utils";
import { AirportMap } from "./airport-map";
import { LocationOptions } from "./location-options";

type Stop = "pickup" | "return";
type Props = {
  trip: Trip;
  stop: Stop;
  places: Location[];
  onChange: (trip: Trip) => void;
  at?: string;
  saved?: boolean;
};

const input = "mt-1.5 block h-12 w-full min-w-0 max-w-full rounded-xl border border-[#cbd6ce] bg-white px-3 text-base font-medium";
const shortcut = "inline-flex min-h-10 items-center gap-1.5 rounded-lg text-sm font-extrabold text-[#1b634b] hover:underline underline-offset-4";

export function MapDialog({ airport, label, initial, apply, close }: {
  airport: Location; label: string; initial?: PickupPin;
  apply: (pin: PickupPin) => void; close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [point, setPoint] = useState<GeoPoint | undefined>(initial);
  const [name, setName] = useState(initial?.label ?? "");
  const [coordinates, setCoordinates] = useState("");
  const [problem, setProblem] = useState("");
  const [locating, setLocating] = useState(false);
  const gps = useRef(0);
  const rate = airport.airportPickupFee;
  const charge = point && feeForPoint(point, rate);

  useEffect(() => {
    const modal = dialog.current!;
    modal.showModal();
    return () => modal.close();
  }, []);

  function select(next?: GeoPoint) {
    gps.current++;
    setLocating(false);
    if (!next || !localPoint(next)) {
      setPoint(undefined);
      setProblem("Choose a point in the Sandakan area or enter coordinates like 5.90083, 118.06139.");
      return;
    }
    setCoordinates("");
    setProblem("");
    setPoint({ lat: next.lat, lng: next.lng });
  }

  function locate() {
    if (!navigator.geolocation) {
      setPoint(undefined);
      return setProblem("Location access is unavailable. Tap the map to place your pin.");
    }
    const id = ++gps.current;
    setLocating(true);
    setProblem("");
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (dialog.current && id === gps.current) select({ lat: coords.latitude, lng: coords.longitude });
    }, () => {
      if (!dialog.current || id !== gps.current) return;
      setLocating(false);
      setPoint(undefined);
      setProblem("Couldn’t get your location. Tap the map or paste coordinates instead.");
    }, { enableHighAccuracy: true, timeout: 10000 });
  }

  function confirm() {
    if (!point || charge === undefined || locating || coordinates) return;
    const pin = { lat: point.lat, lng: point.lng, label: name.trim() };
    const error = pinError(pin, airport, label.toLowerCase());
    if (error) return setProblem(error);
    apply(pin);
    close();
  }

  return (
    <dialog ref={dialog} aria-labelledby={title} onCancel={close}
      className="m-auto max-h-[94dvh] w-[min(95vw,39rem)] overflow-y-auto overscroll-contain rounded-3xl bg-white p-4 text-sm font-medium text-[#102e26] shadow-xl backdrop:bg-[#061c17]/60 sm:p-6">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 id={title} className="text-xl font-extrabold tracking-tight sm:text-2xl">Pin your {label.toLowerCase()}</h2>
        <button type="button" className="rounded-full bg-[#f0f5f2] p-3" aria-label="Close map" onClick={close}><X size={18} /></button>
      </div>
      <p className="mb-3 leading-relaxed text-[#486358]">
        Free within 5 km of Sandakan Airport. {rate
          ? <><strong>{formatCurrency(rate)} per stop</strong> beyond the circle. Pickup and drop-off are charged separately.</>
          : "For stops beyond the circle, choose a listed location."}
      </p>
      <AirportMap label={label} value={point} onChange={select} />
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3">
        <button type="button" className={shortcut} disabled={locating} onClick={locate}>
          <LocateFixed size={17} />{locating ? "Locating…" : "Use my location"}
        </button>
        <details className="group text-sm open:order-last open:w-full">
          <summary className="cursor-pointer py-2 font-bold underline underline-offset-4">Paste coordinates</summary>
          <div className="mb-2 flex items-end gap-2">
            <label className="min-w-0 flex-1 font-bold">Latitude, longitude
              <input autoComplete="off" className={input} value={coordinates} maxLength={60}
                placeholder="5.90083, 118.06139" onChange={e => { setCoordinates(e.target.value); setProblem(""); }}
                onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); select(parseCoordinates(coordinates)); } }} />
            </label>
            <button className="action dark h-12 px-3!" type="button" onClick={() => select(parseCoordinates(coordinates))}>Set pin</button>
          </div>
          <p className="mb-3 text-xs text-[#486358]">Copy the two numbers from Google Maps. Short links won’t work.</p>
        </details>
      </div>
      <div role="status" className={"my-2 rounded-xl px-3 py-3 leading-relaxed " + (point && charge === undefined ? "bg-amber-50 text-amber-950" : "bg-[#eff6ee]")}>
        {point ? <>
          <div className="flex flex-wrap items-center justify-between gap-x-2 font-extrabold">
            <span>{formatDistance(point)} from Sandakan Airport</span>
            <span>{charge === undefined ? "Outside service zone" : charge ? formatCurrency(charge) + " fee" : "No fee"}</span>
          </div>
          <div className="mt-1 text-xs">{point.lat.toFixed(6)}, {point.lng.toFixed(6)} · Straight-line distance</div>
          {charge === undefined && <p className="mt-1">Choose a point within 5 km or use a listed location.</p>}
        </> : "Tap the map to place your pin. Drag it to adjust the meeting point."}
      </div>
      <label className="block pt-2 font-bold">Address or landmark
        <input className={input} value={name} maxLength={90} placeholder="Hotel name, entrance or street address"
          onChange={event => { setName(event.target.value); setProblem(""); }}
          onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); confirm(); } }} />
      </label>
      {problem && <p className="field-error" role="alert">{problem}</p>}
      <div className="mt-4 flex items-center gap-3">
        <button className="min-h-12 px-2 font-bold" type="button" onClick={close}>Cancel</button>
        <button className="action lime flex-1" type="button" onClick={confirm}
          disabled={!point || charge === undefined || locating || !!coordinates || name.trim().length < 2}>
          <Check size={18} />Use this {label.toLowerCase()}
        </button>
      </div>
    </dialog>
  );
}

export function StopPicker({ trip, stop, places, onChange, at, saved }: Props) {
  const [open, setOpen] = useState(false);
  const pickup = stop === "pickup";
  const label = pickup ? "Pick-up" : "Drop-off";
  const pinKey = pickup ? "pickupPin" : "returnPin";
  const pin = trip[pinKey];
  const place = places.find(item => item.id === trip[stop]);
  const airport = places.find(item => item.id === AIRPORT_ID && item.type === "airport" && (!at || isOpen(item, at)));
  const point = pin ?? (place && locationPoint(place));
  const fee = pin ? feeForPoint(pin, airport?.airportPickupFee) : (pickup ? place?.pickupFee : place?.returnFee) ?? 0;
  const other = !pickup && trip.pickupPin && !samePickupPin(trip.pickupPin, pin) ? trip.pickupPin : undefined;
  const apply = (value: PickupPin) => onChange({ ...trip, [stop]: AIRPORT_ID, [pinKey]: value });

  return (
    <div className="min-w-0 text-sm">
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-x-2">
        <span className="font-bold">{label} location</span>
        {airport && <button type="button" className={shortcut} aria-haspopup="dialog"
          aria-label={(pin ? "Edit " : "Choose ") + label.toLowerCase() + " on map"} onClick={() => setOpen(true)}>
          <MapPinned size={17} aria-hidden="true" />{pin ? "Edit pin" : "Choose on map"}
        </button>}
      </div>
      <div className="relative">
        <MapPin size={17} className="pointer-events-none absolute top-4 left-3 text-[#386554]" aria-hidden="true" />
        <select aria-label={label + " location"} name={stop} required className={input + " mt-0! pl-10! font-semibold!"}
          value={place ? pin ? "map" : place.id : ""}
          onChange={e => onChange({ ...trip, [stop]: e.target.value, [pinKey]: undefined })}>
          <option value="" disabled>Select a location</option>
          {pin && <option value="map" disabled>Pin · {pin.label}</option>}
          <LocationOptions places={places} pickup={pickup} at={at} />
        </select>
      </div>
      {place && <p className="mt-1.5 text-xs leading-5 font-medium text-[#52695f]">
        {point && (place.id !== AIRPORT_ID || pin) && <>{formatDistance(point)} from Sandakan Airport · </>}
        {saved ? "Saved rate" : fee === undefined ? "Choose another point" : fee ? formatCurrency(fee) + " fee" : "No fee"}
      </p>}
      {airport && other && feeForPoint(other, airport.airportPickupFee) !== undefined &&
        <button type="button" className={shortcut} onClick={() => apply(other)}>Use pick-up pin for drop-off</button>}
      {airport && open && <MapDialog airport={airport} label={label} initial={pin} apply={apply} close={() => setOpen(false)} />}
    </div>
  );
}
