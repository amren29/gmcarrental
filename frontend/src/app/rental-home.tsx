"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, ArrowRight, ArrowUpRight, MapPin } from "lucide-react";
import { SearchForm } from "@/components/booking/search-form";
import { VehicleCard } from "@/components/vehicles/vehicle-card";
import { VEHICLES } from "@/lib/catalogue";
import { formatCurrency } from "@/lib/utils";
import { tripQuery, withDuration, supportsTrip, type Trip } from "@/lib/rental";

const scenes = [
  { id: "v6", image: "/sabah-x50.png" },
  { id: "v2", image: "/sabah-drive.png" },
];
const rates = [
  { label: "Daily", days: 1 }, { label: "Weekly", days: 7 }, { label: "Monthly", days: 30 },
] as const;
const featured = ["v3", "v1", "v6", "v5", "v8", "v2", "v4", "v7"];

export function RentalHome({ initial, today }: { initial: Trip; today: string }) {
  const [trip, setTrip] = useState(initial);
  const [slide, setSlide] = useState(0);
  const [period, setPeriod] = useState<1 | 7 | 30>(1);
  const hero = scenes[slide];
  const model = VEHICLES.find(v => v.id === hero.id)!;
  const selection = featured.map(id => VEHICLES.find(v => v.id === id))
    .filter(v => v && supportsTrip(v, trip)).slice(0, 4);
  const rateTrip = period === 1 ? trip : withDuration(trip, period);
  const query = tripQuery(rateTrip);
  return (
    <>
      <section className="rental-hero" id="search">
        <div className="hero-scene">
          {scenes.map(({ image, id }, index) => (
            <Image key={id} src={image} alt="" fill sizes="(max-width: 700px) 180vw, 120vw"
              preload={index === 0} className={"hero-image scene-" + id + (index === slide ? " visible" : "")} />
          ))}
        </div>
        <div className="wrap hero-inner">
          <div className="rental-search">
            <p className="eyebrow"><MapPin size={16} strokeWidth={2.5} />Kota Kinabalu, Malaysia</p>
            <h1>Rent a car in <span>Sabah</span></h1>
            <SearchForm layout="hero" initial={initial} today={today} onTripChange={setTrip} />
          </div>
          <div className="featured-model">
            <Link aria-live="polite" href={"/vehicles/" + model.id + "?" + tripQuery(trip)}>
              <span>{model.brand} {model.model}</span>
              <span>{formatCurrency(model.dailyPrice)} / day</span><ArrowUpRight size={17} />
            </Link>
            <div className="show-controls">
              <button aria-label="Previous featured car" onClick={() => setSlide((slide + scenes.length - 1) % scenes.length)}><ArrowLeft /></button>
              <button aria-label="Next featured car" onClick={() => setSlide((slide + 1) % scenes.length)}><ArrowRight /></button>
            </div>
          </div>
        </div>
      </section>
      <section className="wrap fleet-preview" id="rates">
        <div className="section-heading">
          <h2>Popular rental cars</h2>
          <div role="group" aria-label="Compare rental rates" className="rate-tabs">
            {rates.map(({ label, days }) => (
              <button key={days} aria-pressed={period === days} onClick={() => setPeriod(days)}>{label}</button>
            ))}
          </div>
          <Link className="text-link" href={"/vehicles?" + query}>View all cars <ArrowRight size={18} /></Link>
        </div>
        {selection.length ? <div className="car-grid">
          {selection.map(vehicle => vehicle && <VehicleCard key={vehicle.id} vehicle={vehicle} trip={rateTrip} rate={period} />)}
        </div> : <p className="sample-note">Choose both locations above to see cars for this trip.</p>}
        <p className="sample-note">{period !== 1 && ("Selecting a car sets a " + period + "-day rental from your chosen pickup time. ")}
          Sample vehicles, rates and pickup points. Staff confirm availability before pickup.</p>
      </section>
    </>
  );
}
