"use client";

import { useSettings } from "@/components/site-settings";

import Link from "next/link";
import { ArrowRight, BriefcaseBusiness, Heart, Settings2, UsersRound } from "lucide-react";
import { useSaved } from "./saved";
import { VehiclePhoto } from "./vehicle-photo";
import { categories } from "@/lib/format-trip";
import { formatCurrency } from "@/lib/utils";
import { estimate, rentalCost, tripQuery, type Trip } from "@/lib/rental";
import type { Vehicle } from "@/types";

export function Specs({ vehicle }: { vehicle: Vehicle }) {
  return (
    <ul className="car-specs">
      <li><UsersRound />{vehicle.seats} seats</li>
      <li><Settings2 />{vehicle.transmission === "automatic" ? "Auto" : "Manual"}</li>
      <li><BriefcaseBusiness />{vehicle.luggage} {vehicle.luggage === 1 ? "bag" : "bags"}</li>
    </ul>
  );
}

export function VehicleCard({ vehicle, trip, rate, compare }: {
  vehicle: Vehicle; trip?: Trip; rate?: 1 | 7 | 30;
  compare?: { selected: boolean; full: boolean; toggle: () => void };
}) {
  const { locations } = useSettings();
  const { saved, toggle } = useSaved();
  const liked = saved.includes(vehicle.id);
  const name = vehicle.brand + " " + vehicle.model;
  const quote = trip ? estimate(vehicle, trip, [], locations) : null;
  const unit = rate === 7 ? "week" : rate === 30 ? "month" : "day";
  const price = rentalCost(vehicle, rate || 1);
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
        <h3 className="wrap-anywhere"><Link href={"/vehicles/" + vehicle.id + (trip ? "?" + tripQuery(trip) : "")}>{name}</Link></h3>
        <Specs vehicle={vehicle} />
        <div className="card-price">
          <div>
            <strong>{formatCurrency(price)}</strong><span> / {unit}</span>
            {quote && !rate && <p>{formatCurrency(quote.total)} for {quote.days} {quote.days === 1 ? "day" : "days"}</p>}
          </div>
          <span className="card-arrow">View car <ArrowRight size={15} /></span>
        </div>
        {compare && <label className="compare-choice">
          <input type="checkbox" className="check-input" aria-label={"Compare " + name} checked={compare.selected}
            disabled={compare.full && !compare.selected} onChange={compare.toggle} />
          Compare
        </label>}
      </div>
    </article>
  );
}
