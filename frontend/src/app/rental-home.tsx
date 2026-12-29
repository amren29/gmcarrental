"use client";

import { useState } from "react";
import styles from "./rental-home.module.css";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, ArrowRight, ArrowUpRight, MapPin } from "lucide-react";
import { SearchForm } from "@/components/booking/search-form";
import { VehicleCard } from "@/components/vehicles/vehicle-card";
import { VehiclePhoto } from "@/components/vehicles/vehicle-photo";
import type { FleetCar } from "@/lib/fleet-fields";
import { formatCurrency } from "@/lib/utils";
import { tripQuery, withDuration, supportsTrip, type Trip } from "@/lib/rental";

// Only use an illustration while its original vehicle and cover photo match.
// If staff replace a car or cover, display their own photo instead.
const banners = [
  ["v6", "Proton", "X50", "proton-x50", "x50"],
  ["v2", "Honda", "CR-V", "honda-cr-v", "drive"],
  ["v1", "Toyota", "Vios", "toyota-vios", "toyota-vios"],
  ["v3", "Perodua", "Myvi", "perodua-myvi", "perodua-myvi"],
  ["v4", "BMW", "5 Series", "bmw-5-series", "bmw-5-series"],
] as const;

function landscape(car: FleetCar) {
  const banner = banners.find(([id, brand, model, photo]) => car.id === id &&
    car.brand === brand && car.model === model && car.images[0] === `/fleet/${photo}.jpg`);
  return banner && `/sabah-${banner[4]}.png`;
}

const rates = [
  { label: "Daily", days: 1 }, { label: "Weekly", days: 7 }, { label: "Monthly", days: 30 },
] as const;
const featured = ["v3", "v1", "v6", "v5", "v8", "v2", "v4", "v7"];

export function RentalHome({ vehicles, initial, today }: { vehicles: FleetCar[]; initial: Trip; today: string }) {
  const [trip, setTrip] = useState(initial);
  const [slide, setSlide] = useState(0);
  const [period, setPeriod] = useState<1 | 7 | 30>(1);
  const available = vehicles.filter(v => supportsTrip(v, trip));
  const selection = available.slice().sort((a, b) => featured.indexOf(a.id) - featured.indexOf(b.id)).slice(0, 4);
  const primary = banners.flatMap(([id]) => available.filter(car => car.id === id && car.images.length));
  const otherCars = available.filter(car => car.images.length && !primary.includes(car));
  const scenes = [...primary, ...otherCars].slice(0, 5);
  const current = slide < scenes.length ? slide : 0;
  const model = scenes[current];
  const rateTrip = period === 1 ? trip : withDuration(trip, period);
  const query = tripQuery(rateTrip);
  if (!vehicles.length) return (
    <section id="search" className="bg-[#10251f] text-white py-20">
      <div className="wrap">
        <p className="eyebrow"><MapPin size={16} />Sandakan, Sabah</p>
        <h1 className="page-heading mt-4">Rent a car in <span className="text-[var(--lime)]">Sabah</span></h1>
        <p className="mt-4">No cars are currently listed. Please check back later for available cars and rates.</p>
        <Link href="/request-status" className="action lime mt-6">Track an existing request <ArrowRight size={17} /></Link>
      </div>
    </section>
  );
  return (
    <>
      <section className="rental-hero" id="search">
        <div className="hero-scene">
          {scenes.map((car, index) => {
            const image = landscape(car);
            return image ? (
              <Image key={car.id} src={image} alt="" fill sizes="(max-width: 700px) 180vw, 120vw"
                preload={index === 0} className={"hero-image scene-" + car.id + (car === model ? " visible" : "")} />
            ) : car === model ? (
              <div key={car.id} className={styles.studio}>
                <div className={styles.car}><VehiclePhoto vehicle={car} eager /></div>
              </div>
            ) : null;
          })}
        </div>
        <div className="wrap hero-inner">
          <div className="rental-search">
            <p className="eyebrow"><MapPin size={16} strokeWidth={2.5} />Sandakan, Sabah</p>
            <h1>Rent a car in <span>Sabah</span></h1>
            <SearchForm layout="hero" initial={initial} today={today} onTripChange={setTrip} />
          </div>
          {model ? <div className="featured-model min-w-0 min-[761px]:max-w-[50%]">
            <Link aria-live="polite" className="min-w-0" href={"/vehicles/" + model.id + "?" + tripQuery(trip)}>
              <span className="truncate">{model.brand} {model.model}</span>
              <span className="whitespace-nowrap">{formatCurrency(model.dailyPrice)} / day</span><ArrowUpRight size={17} />
            </Link>
            {scenes.length > 1 && <div className="show-controls shrink-0">
              <span className="hidden text-xs font-bold tabular-nums lg:inline" aria-hidden="true">{current + 1} / {scenes.length}</span>
              <button aria-label="Previous featured car" onClick={() => setSlide((current + scenes.length - 1) % scenes.length)}><ArrowLeft /></button>
              <button aria-label="Next featured car" onClick={() => setSlide((current + 1) % scenes.length)}><ArrowRight /></button>
            </div>}
          </div> : <p className="order-2 my-6 text-sm font-semibold max-w-xs">
            {available.length ? "Compare rates and features in the list below." : "Choose pickup and drop-off locations to find a car."}
          </p>}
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
          {selection.map(vehicle => <VehicleCard key={vehicle.id} vehicle={vehicle} trip={rateTrip} rate={period} />)}
        </div> : <p className="sample-note">{trip.pickup && trip.return
          ? "No cars serve both locations. Try a different pickup or drop-off point."
          : "Choose both locations above to see cars for this trip."}</p>}
        <p className="sample-note">{period !== 1 && ("Selecting a car sets a " + period + "-day rental from your chosen pickup time. ")}
          Trips outside Sandakan cost an extra RM50 per rental day and require at least two rental days. Staff confirm the price and availability.</p>
      </section>
    </>
  );
}
