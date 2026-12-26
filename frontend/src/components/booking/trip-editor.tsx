"use client";

import { useState, type ReactNode } from "react";
import { tripQuery, type Trip } from "@/lib/rental";
import { SearchForm } from "./search-form";
import { RentalSteps } from "./rental-steps";

export function TripEditor({ trip, savedOnly, error, children, vehicleId }: {
  trip: Trip; savedOnly?: boolean; error?: string | null; children: ReactNode; vehicleId?: string;
}) {
  const [edited, setEdited] = useState(false);
  const [reset, setReset] = useState(0);
  const search = (
    <SearchForm key={reset} initial={trip} onTripChange={next => setEdited(tripQuery(next) !== tripQuery(trip))}
      target={vehicleId ? "/vehicles/" + vehicleId : savedOnly ? "/vehicles?saved=1" : "/vehicles"}
      action={vehicleId ? "Update trip" : "Search cars"} />
  );
  const notice = edited && (
    <div className="change-notice" role="status">
      <p>{vehicleId ? "Update your trip to check this car and see your new estimate." : "Search again to check cars for your new dates and locations."}</p>
      <button onClick={() => { setEdited(false); setReset(reset + 1); }}>Undo changes</button>
    </div>
  );

  if (vehicleId) return (
    <>
      <div className="review-side">
        {edited ? <aside className="summary"><h2>Your trip has changed</h2>
          <a className="action lime w-full mt-5" href="#edit-trip">Review changes</a>
        </aside> : children}
      </div>
      <section id="edit-trip" className="scroll-mt-6 trip-edit">
        <h2 className="mb-4 text-2xl font-extrabold tracking-tight">Edit your trip</h2>
        {search}
        {notice}
      </section>
    </>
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
          {!edited && error && <p className="field-error" role="alert">{error}</p>}
        </div>
      </div>
      <div hidden={edited}>{children}</div>
    </>
  );
}
