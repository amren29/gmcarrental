import { useState } from "react";
import { RefreshCw, Search } from "lucide-react";
import { VehiclePhoto } from "@/components/vehicles/vehicle-photo";
import { LocationOptions } from "@/components/booking/location-options";
import { useSettings } from "@/components/site-settings";
import type { FleetCar } from "@/lib/fleet-fields";
import { estimate, movePickup, rentalDays, type Trip } from "@/lib/rental";
import { formatCurrency } from "@/lib/utils";

export const panel = "min-w-0 rounded-2xl border border-[#dce5df] bg-white p-5 sm:p-6";
export const field = "mt-2 block h-11 w-full min-w-0 max-w-full rounded-xl border border-[#becdc6] bg-white px-3 text-base font-medium";
export const grid = "grid min-w-0 gap-4 text-sm font-bold sm:grid-cols-2 [&>label]:min-w-0";

export function TripFields({ trip, today, change }: {
  trip: Trip; today: string; change: (trip: Trip) => void;
}) {
  const { locations } = useSettings();
  return (
    <section className={panel}>
      <h2 className="mb-5 text-xl font-extrabold tracking-tight">Trip details</h2>
      <div className={grid}>
        {(["pickup", "return"] as const).map(key => {
          const pickup = key === "pickup";
          const label = pickup ? "Pick-up" : "Drop-off";
          const date = pickup ? "pickupDate" : "returnDate";
          const time = pickup ? "pickupTime" : "returnTime";
          const location = locations.find(item => item.id === trip[key]);
          const fee = (pickup ? location?.pickupFee : location?.returnFee) ?? 0;
          return (
            <div key={key} className="min-w-0">
              <label className="block">{label} location
                <select required className={field} value={location?.id ?? ""} onChange={e => {
                  const samePlace = pickup && trip.pickup === trip.return;
                  change({ ...trip, [key]: e.target.value, ...(samePlace && { return: e.target.value }) });
                }}>
                  {!location && <option value="" disabled>Select a location</option>}
                  <LocationOptions places={locations} pickup={pickup} />
                </select>
              </label>
              {location && <p className="mt-1.5 text-xs font-medium text-[#52695f]">
                {location.operatingHours} · {fee > 0 ? formatCurrency(fee) + " fee" : "No fee"}
              </p>}
              <div className="mt-4 grid min-w-0 grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] gap-2 max-[375px]:grid-cols-1">
                <label className="min-w-0">{label} date
                  <input required type="date" className={field + " !px-2"} value={trip[date]}
                    min={pickup ? today : trip.pickupDate || today} max="9999-12-31"
                    onChange={e => change(pickup ? movePickup(trip, e.target.value) : { ...trip, returnDate: e.target.value })} />
                </label>
                <label className="min-w-0">{label} time
                  <input required type="time" className={field + " !px-2"} value={trip[time]}
                    onChange={e => change({ ...trip, [time]: e.target.value })} />
                </label>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function CarList({ cars, trip, selected, choose, refresh, ready, error, missingCar }: {
  cars: FleetCar[]; trip: Trip; selected: string; choose: (id: string) => void; refresh: () => void;
  ready: boolean; error?: string; missingCar: boolean;
}) {
  const [search, setSearch] = useState("");
  const term = search.toLowerCase().trim();
  const matches = cars.filter(car => [car.brand, car.model, car.id].join(" ").toLowerCase().includes(term));
  const days = rentalDays(trip);
  const chosen = cars.find(car => car.id === selected);
  return (
    <section className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-extrabold tracking-tight">Available cars</h2>
        <button type="button" className="flex min-h-10 items-center gap-2 text-sm font-bold hover:underline" onClick={refresh}>
          <RefreshCw size={15} aria-hidden="true" /> Check again
        </button>
      </div>
      {error ? <p role="alert" className="field-error">{error}</p> : !ready ?
        <p role="status" className="mt-3 text-sm text-[#52695f]">Checking availability…</p> :
        <>
          {((selected && !chosen) || (!selected && missingCar)) && (
            <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-950">
              The selected car is unavailable for this trip. Change the trip or choose another car.
            </p>
          )}
          {!cars.length ? <p role="status" className="mt-3 text-sm text-[#52695f]">
            No cars available. Try different dates, times or locations.
          </p> : <>
            <div className="my-3 flex flex-wrap items-center justify-between gap-3 text-sm text-[#52695f]">
              <p role="status">{cars.length} {cars.length === 1 ? "car" : "cars"} · Rental for {days} {days === 1 ? "day" : "days"}</p>
              <label className="flex h-10 w-full items-center gap-2 rounded-xl border border-[#becdc6] px-3 sm:w-56">
                <Search size={16} aria-hidden="true" />
                <input type="search" aria-label="Search cars" placeholder="Search cars" value={search}
                  onKeyDown={event => { if (event.key === "Enter") event.preventDefault(); }}
                  className="w-full min-w-0 text-base" onChange={e => setSearch(e.target.value)} />
              </label>
            </div>
            <div role="radiogroup" aria-label="Available cars" className="grid max-h-80 gap-2 overflow-y-auto p-1">
              {!matches.length && <p className="py-4 text-sm text-[#52695f]">No matching car. Try its brand, model or ID.</p>}
              {matches.map(car => {
                const name = car.brand + " " + car.model;
                return (
                  <label key={car.id} className="flex min-w-0 cursor-pointer items-center gap-3 rounded-xl border border-[#dce5df] p-3 hover:border-[#819c8e] has-checked:border-[#547862] has-checked:bg-[#f2fbe2]">
                    <input type="radio" className="size-4 shrink-0 accent-[#102e26]" name="vehicleId" value={car.id}
                      aria-label={name + " · " + car.id.toUpperCase()} checked={selected === car.id} onChange={() => choose(car.id)} />
                    <span className="hidden h-12 w-20 shrink-0 sm:block"><VehiclePhoto vehicle={car} /></span>
                    <span className="min-w-0 text-sm font-extrabold wrap-anywhere">{name}
                      <span className="mt-1 block text-xs font-medium text-[#52695f]">{car.id.toUpperCase()} · {car.seats} seats · {car.transmission}</span>
                    </span>
                    <span className="ml-auto shrink-0 text-sm font-extrabold tabular-nums">{formatCurrency(estimate(car, trip).rental)}</span>
                  </label>
                );
              })}
            </div>
          </>}
        </>}
    </section>
  );
}
