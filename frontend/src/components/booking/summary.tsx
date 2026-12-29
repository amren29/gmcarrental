"use client";

import Link from "next/link";
import { ArrowRight, Search } from "lucide-react";
import { reselectMessage, useMapDraft } from "./map-draft";
import { AIRPORT_ID, pinError } from "@/lib/airport-pickup";
import { estimate, OUTSIDE_DAILY_FEE, tripQuery, type Trip } from "@/lib/rental";
import { formatCurrency } from "@/lib/utils";
import { tripLines } from "@/lib/format-trip";
import type { Vehicle } from "@/types";
import { useSettings } from "@/components/site-settings";
import { VehiclePhoto } from "../vehicles/vehicle-photo";

export function Summary({ vehicle, trip: initial, outsideSandakan, error: originalError, onChangeSearch }: {
  vehicle: Vehicle; trip: Trip; outsideSandakan?: boolean; error?: string | null;
  onChangeSearch?: (event: { preventDefault: () => void }) => void;
}) {
  const { locations } = useSettings();
  const { restore } = useMapDraft();
  const trip = onChangeSearch ? initial : restore(initial);
  const base = locations.find(place => place.id === AIRPORT_ID);
  const stopError = !trip.pickup || !trip.return ? reselectMessage :
    base && ((trip.pickupPin && pinError(trip.pickupPin, base, "pickup")) ||
      (trip.returnPin && pinError(trip.returnPin, base, "drop-off")));
  const error = originalError || (!onChangeSearch && stopError);
  const quote = estimate(vehicle, trip, [], locations, outsideSandakan);
  const query = tripQuery({ ...trip, pickup: trip.pickup || AIRPORT_ID, return: trip.return || AIRPORT_ID });
  return (
    <aside className="summary">
      {onChangeSearch && <div className="flex items-center gap-4 mb-6">
        <div className="w-[35%]"><VehiclePhoto vehicle={vehicle} /></div>
        <p className="font-extrabold text-xl tracking-tight">{vehicle.brand} {vehicle.model}</p>
      </div>}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <h2>Your trip</h2>
        {!error && <Link className="text-link" onNavigate={onChangeSearch} href={"/vehicles?" + query}>
          <Search size={15} aria-hidden="true" /> Change search
        </Link>}
      </div>
      <dl>
        {tripLines(trip, locations).map(stop => <div className="stop" key={stop.label}>
          <dt>{stop.label}</dt>
          <dd className="min-w-0 wrap-anywhere">{stop.place}<br />{stop.date} · {stop.time}</dd>
        </div>)}
      </dl>
      <dl className="totals">
        <div><dt>Rental · {quote.days} {quote.days === 1 ? "day" : "days"}</dt><dd>{formatCurrency(quote.rental)}</dd></div>
        {!!quote.pickupFee && <div><dt>Pickup fee</dt><dd>{formatCurrency(quote.pickupFee)}</dd></div>}
        {!!quote.returnFee && <div><dt>Return fee</dt><dd>{formatCurrency(quote.returnFee)}</dd></div>}
        {!!quote.outsideFee && <div><dt>Outside Sandakan · {quote.days} × RM{OUTSIDE_DAILY_FEE}</dt><dd>{formatCurrency(quote.outsideFee)}</dd></div>}
        <div className="total gap-2"><dt>Estimated total</dt><dd>{stopError ? "Choose stops" : formatCurrency(quote.total)}</dd></div>
        <div><dt>Separate deposit</dt><dd>{formatCurrency(quote.deposit)}</dd></div>
      </dl>
      {!onChangeSearch && <p className="sample-note">Driving outside Sandakan costs RM{OUTSIDE_DAILY_FEE} extra per rental day, with a two-day minimum.</p>}
      {error && <>
        <p className="field-error" role="alert">{error}</p>
        <Link className="action dark w-full mt-4" href={"/vehicles?" + query}>Change search <ArrowRight size={18} /></Link>
      </>}
      {!onChangeSearch && !error && <Link className="action lime w-full mt-6" href={"/booking/" + vehicle.id + "?" + query}>
        Request this car <ArrowRight size={18} /></Link>}
      <p className="sample-note">Staff will confirm the price and availability before pickup. No payment is taken online.</p>
    </aside>
  );
}
