"use client";

import { useSettings } from "@/components/site-settings";

import Link from "next/link";
import { useRef } from "react";
import { ArrowRight, X } from "lucide-react";
import { VehiclePhoto } from "@/components/vehicles/vehicle-photo";
import { estimate, rentalDays, tripQuery, type Trip } from "@/lib/rental";
import { formatCurrency } from "@/lib/utils";
import type { Vehicle } from "@/types";

const rows: [string, (car: Vehicle) => string | number][] = [
  ["Seats", car => car.seats],
  ["Bags", car => car.luggage],
  ["Transmission", car => car.transmission],
  ["Fuel", car => car.fuelType],
  ["Mileage", car => car.unlimitedMileage ? "Unlimited" : car.mileage],
  ["Daily rate", car => formatCurrency(car.dailyPrice)],
  ["Separate deposit", car => formatCurrency(car.deposit)],
];

export function Compare({ cars, trip, clear }: { cars: Vehicle[]; trip: Trip; clear: () => void }) {
  const { locations } = useSettings();
  const dialog = useRef<HTMLDialogElement>(null);
  const days = rentalDays(trip);
  if (!cars.length) return null;
  return (
    <div className="compare-dock">
      <div className="min-w-0">
        <p role="status" className="font-extrabold">{cars.length} of 3 selected</p>
        <p className="hidden sm:block truncate text-sm text-white/80">{cars.map(car => car.brand + " " + car.model).join(" · ")}</p>
      </div>
      <button className="text-sm font-bold underline underline-offset-4 ml-auto" onClick={clear}>Clear</button>
      <button className="action lime" disabled={cars.length < 2} onClick={() => dialog.current?.showModal()}>
        Compare <ArrowRight size={15} />
      </button>
      <dialog ref={dialog} aria-labelledby="comparison-title" className="comparison">
        <div className="flex justify-between gap-4 items-center pb-4">
          <h2 id="comparison-title" className="font-extrabold text-2xl tracking-tight">Compare cars</h2>
          <button onClick={() => dialog.current?.close()} aria-label="Close comparison" className="p-2 rounded-full bg-[#eef1ee]"><X size={19}/></button>
        </div>
        <div className="overflow-x-auto">
          <table>
            <thead>
              <tr>
                <th scope="col">Your options</th>
                {cars.map(car => <th key={car.id} scope="col" className="wrap-anywhere"><div className="mx-auto max-w-44 aspect-[2]"><VehiclePhoto vehicle={car}/></div>{car.brand} {car.model}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map(([label, get]) => <tr key={label}>
                <th scope="row">{label}</th>{cars.map(car => <td key={car.id} className="capitalize">{get(car)}</td>)}
              </tr>)}
              <tr className="font-extrabold bg-[#eff9d8]">
                <th scope="row">{days} {days === 1 ? "day" : "days"} total</th>
                {cars.map(car => <td key={car.id}>{formatCurrency(estimate(car, trip, [], locations).total)}</td>)}
              </tr>
              <tr>
                <th scope="row">Car details</th>
                {cars.map(car => <td key={car.id}>
                  <Link className="text-link" href={"/vehicles/" + car.id + "?" + tripQuery(trip)}
                    aria-label={"View " + car.brand + " " + car.model}>View car <ArrowRight size={15}/></Link>
                </td>)}
              </tr>
            </tbody>
          </table>
        </div>
        <p className="sample-note">Estimates include pickup and return fees. The deposit and any travel outside Sandakan are separate. Staff confirm the final price.</p>
      </dialog>
    </div>
  );
}
