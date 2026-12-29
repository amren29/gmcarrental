"use client";

import { useState, type ReactNode } from "react";
import { tripQuery, type Trip } from "@/lib/rental";
import { reselectMessage, useMapDraft } from "./map-draft";
import { samePickupPin } from "@/lib/airport-pickup";
import { SearchForm } from "./search-form";
import { RentalSteps } from "./rental-steps";

export function TripEditor({ trip: initial, savedOnly, error, children }: {
  trip: Trip; savedOnly?: boolean; error?: string | null; children: ReactNode;
}) {
  const trip = useMapDraft().restore(initial);
  const expired = !trip.pickup || !trip.return;
  const [edited, setEdited] = useState(false);
  const [reset, setReset] = useState(0);
  const search = (
    <SearchForm key={reset} initial={trip} onTripChange={next => setEdited(tripQuery(next) !== tripQuery(trip) ||
      !samePickupPin(trip.pickupPin, next.pickupPin) || !samePickupPin(trip.returnPin, next.returnPin))}
      target={savedOnly ? "/vehicles?saved=1" : "/vehicles"} />
  );
  const notice = edited && (
    <div className="change-notice" role="status">
      <p>Search again to check cars for your new dates and locations.</p>
      <button onClick={() => { setEdited(false); setReset(reset + 1); }}>Undo changes</button>
    </div>
  );

  return (
    <>
      <div className="bg-[#f3f6f2] py-7 sm:py-8">
        <div className="wrap">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
            <h1 className="page-heading">{savedOnly ? "Saved cars" : "Choose your car"}</h1>
            <RentalSteps step={1} />
          </div>
          {search}
          {notice}
          {expired && !edited && <p role="alert" className="field-error">{reselectMessage}</p>}
          {!edited && error && <p className="field-error" role="alert">{error}</p>}
        </div>
      </div>
      <div hidden={edited || expired}>{children}</div>
    </>
  );
}
