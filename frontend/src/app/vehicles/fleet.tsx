"use client";

import { useMapDraft } from "@/components/booking/map-draft";
import { useSettings } from "@/components/site-settings";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpDown, SlidersHorizontal } from "lucide-react";
import { VehicleCard } from "@/components/vehicles/vehicle-card";
import { useSaved } from "@/components/vehicles/saved";
import { estimate, tripQuery, type Trip } from "@/lib/rental";
import { categories } from "@/lib/format-trip";
import { Compare } from "./compare";
import type { Vehicle } from "@/types";

export function Fleet({ vehicles, trip: initial, savedOnly, category, emptyFleet }: {
  vehicles: Vehicle[]; trip: Trip; savedOnly: boolean; category: string; emptyFleet: boolean;
}) {
  const { locations } = useSettings();
  const trip = useMapDraft().restore(initial);
  const { saved } = useSaved();
  const [group, setGroup] = useState(category);
  const [sort, setSort] = useState("default");
  const [transmission, setTransmission] = useState("");
  const [fuel, setFuel] = useState("");
  const [seats, setSeats] = useState(0);
  const [budget, setBudget] = useState(0);
  const [advanced, setAdvanced] = useState(false);
  const [unlimited, setUnlimited] = useState(false);
  const [aircon, setAircon] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  if (emptyFleet) return (
    <section className="wrap mt-10 rounded-2xl bg-[var(--soft)] px-6 py-14 text-center">
      <h2 className="font-extrabold text-2xl mb-2">No cars currently listed</h2>
      <p>Check back later for available cars and rates.</p>
    </section>
  );
  const refinements = [transmission, fuel, seats, budget, unlimited, aircon].filter(Boolean).length;
  const pool = savedOnly ? vehicles.filter(v => saved.includes(v.id)) : vehicles;
  const comparison = pool.filter(v => selected.includes(v.id));
  const filtered = pool.filter(v =>
    (!group || v.category === group) && (!transmission || v.transmission === transmission) &&
    (!fuel || v.fuelType === fuel) && v.seats >= seats && (!budget || v.dailyPrice <= budget) &&
    (!unlimited || v.unlimitedMileage) && (!aircon || v.airConditioning));
  const byPrice = (a: Vehicle, b: Vehicle) => estimate(a, trip, [], locations).total - estimate(b, trip, [], locations).total;
  if (sort === "asc") filtered.sort(byPrice);
  if (sort === "desc") filtered.sort((a, b) => byPrice(b, a));
  if (sort === "seats") filtered.sort((a, b) => b.seats - a.seats);
  function reset() {
    setGroup(""); setTransmission(""); setFuel(""); setSeats(0); setBudget(0); setUnlimited(false); setAircon(false);
  }
  return (
    <section className="wrap mt-9">
      <div className="flex flex-wrap justify-between items-center gap-4">
        <div className="chips">
          <button aria-pressed={!group} onClick={() => setGroup("")}>All cars</button>
          {Object.entries(categories).filter(([id]) => pool.some(v => v.category === id)).map(([id, title]) =>
            <button key={id} aria-pressed={id === group} onClick={() => setGroup(id === group ? "" : id)}>{title}</button>)}
        </div>
        <div className="fleet-tools flex flex-wrap gap-3 items-center">
          <button className="action outline-btn text-sm" onClick={() => setAdvanced(!advanced)} aria-expanded={advanced}>
            <SlidersHorizontal size={16} />Filters {refinements > 0 ? "(" + refinements + ")" : ""}
          </button>
          <label className="fleet-sort inline-flex items-center text-sm font-bold"><ArrowUpDown size={15} />
            <select aria-label="Sort cars" value={sort} onChange={e => setSort(e.target.value)}>
              <option value="default">Recommended</option>
              <option value="asc">Lowest price</option>
              <option value="desc">Highest price</option>
              <option value="seats">Most seats</option>
            </select>
          </label>
        </div>
      </div>
      {advanced && <div className="refinements">
        <label>Transmission<select value={transmission} onChange={e => setTransmission(e.target.value)}>
          <option value="">Any</option><option value="automatic">Automatic</option><option value="manual">Manual</option>
        </select></label>
        <label>Fuel<select value={fuel} onChange={e => setFuel(e.target.value)}>
          <option value="">Any</option>{[...new Set(pool.map(v => v.fuelType))].map(t =>
            <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>)}
        </select></label>
        <label>Seats<select value={seats} onChange={e => setSeats(Number(e.target.value))}>
          <option value="0">Any</option><option value="7">7 or more</option>
        </select></label>
        <label>Daily rate<select value={budget} onChange={e => setBudget(Number(e.target.value))}>
          <option value="0">Any price</option>{[100,150,200,300,500].map(n => <option key={n} value={n}>Up to RM{n}</option>)}
        </select></label>
        <label><input type="checkbox" checked={unlimited} onChange={e => setUnlimited(e.target.checked)} />Unlimited mileage</label>
        <label><input type="checkbox" checked={aircon} onChange={e => setAircon(e.target.checked)} />Air conditioning</label>
        <button className="underline" onClick={reset}>Clear filters</button>
      </div>}
      <div className="flex flex-wrap gap-3 items-baseline justify-between my-6 text-sm text-[#586760]">
        <p role="status">{filtered.length} {filtered.length === 1 ? "car" : "cars"} for your trip</p>
        <p>Estimated prices · Staff confirmation required</p>
      </div>
      <div className="car-grid">{filtered.map(vehicle => <VehicleCard key={vehicle.id} trip={trip} vehicle={vehicle}
        compare={{
          selected: selected.includes(vehicle.id),
          full: comparison.length >= 3,
          toggle: () => setSelected(comparison.some(car => car.id === vehicle.id)
            ? selected.filter(id => id !== vehicle.id) : [...comparison.map(car => car.id), vehicle.id]),
        }} />)}</div>
      {!filtered.length && <div className="text-center bg-[#f4f6f4] px-6 py-14 rounded-2xl">
        <h2 className="font-extrabold text-2xl mb-2">{savedOnly && !saved.length ? "No saved cars yet" : "No matching cars"}</h2>
        <p className="mb-6">{savedOnly && !saved.length ? "Use the heart on any car to save it on this device." :
          savedOnly && !pool.length ? "Your saved cars aren’t available for this trip. Try different dates or pickup locations." :
          "Try other dates or pickup points, or adjust your filters."}</p>
        {pool.length ? <button onClick={reset} className="action dark">Clear filters</button> :
          <Link className="action dark" href={savedOnly ? "/vehicles?" + tripQuery(trip) : "/vehicles"}>Browse all cars</Link>}
      </div>}
      <Compare cars={comparison} trip={trip} clear={() => setSelected([])} />
    </section>
  );
}
