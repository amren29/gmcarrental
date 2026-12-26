"use client";

import Link from "next/link";
import { ArrowUpRight, Fuel, Heart, Settings2, UsersRound } from "lucide-react";
import { useSaved } from "./saved";
import { VehiclePhoto } from "./vehicle-photo";
import { categories } from "@/lib/format-trip";
import { formatCurrency } from "@/lib/utils";
import { estimate, tripQuery, type Trip } from "@/lib/rental";
import type { Vehicle } from "@/types";

export function Specs({ vehicle }: { vehicle: Vehicle }) {
  return (
    <ul className="car-specs">
      <li><UsersRound />{vehicle.seats} seats</li>
      <li><Settings2 />{vehicle.transmission === "automatic" ? "Auto" : "Manual"}</li>
      <li className="capitalize"><Fuel />{vehicle.fuelType}</li>
    </ul>
  );
}

export function VehicleCard({ vehicle, trip }: { vehicle: Vehicle; trip?: Trip }) {
  const { saved, toggle } = useSaved();
  const liked = saved.includes(vehicle.id);
  const name = vehicle.brand + " " + vehicle.model;
  const quote = trip ? estimate(vehicle, trip) : null;
  return (
    <article className="car-card">
      <div className="photo-frame">
        <span className="car-tag">{categories[vehicle.category]}</span>
        <button className="save-car" aria-pressed={liked} aria-label={(liked ? "Unsave " : "Save ") + name}
          onClick={() => toggle(vehicle.id)}>
          <Heart size={18} strokeWidth={1.9} fill={liked ? "currentColor" : "none"} />
        </button>
        <div className="car-photo"><VehiclePhoto vehicle={vehicle} /></div>
      </div>
      <div className="car-content">
        <h3><Link href={"/vehicles/" + vehicle.id + (trip ? "?" + tripQuery(trip) : "")}>{name}</Link></h3>
        <Specs vehicle={vehicle} />
        <div className="card-price">
          <div>
            <strong>{formatCurrency(vehicle.dailyPrice)}</strong><span> / day</span>
            {quote && <p>{formatCurrency(quote.total)} for {quote.days} {quote.days === 1 ? "day" : "days"}</p>}
          </div>
          <span className="card-arrow"><ArrowUpRight size={19} /></span>
        </div>
      </div>
    </article>
  );
}
