"use client";

import { useState } from "react";
import Link from "next/link";
import { CarFront, Pencil, Search, X } from "lucide-react";
import { DeleteRecord } from "@/app/admin/cleanup/delete-record";
import { VehiclePhoto } from "@/components/vehicles/vehicle-photo";
import type { FleetCar } from "@/lib/fleet-fields";
import { formatCurrency } from "@/lib/utils";

function FleetRow({ car, blocked, canDelete }: { car: FleetCar; blocked: boolean; canDelete: boolean }) {
  const name = `${car.brand} ${car.model}`;
  const status = blocked ? "Blocked now" : car.status;
  const tone = status === "available" ? "bg-emerald-50 text-emerald-800"
    : status === "inactive" ? "bg-slate-100 text-slate-600" : "bg-amber-50 text-amber-900";
  const rates = [
    ["Daily", car.dailyPrice],
    ["Weekly", car.weeklyPrice],
    ["Monthly", car.monthlyPrice],
  ] as const;

  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-4 px-4 py-4 sm:px-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)_auto] md:gap-6 md:py-3">
      <div className="flex min-w-0 items-center gap-3 sm:gap-5">
        <div className="grid h-14 w-16 shrink-0 place-items-center sm:h-16 sm:w-28">
          <VehiclePhoto vehicle={car} />
        </div>
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <h3 className="text-base font-extrabold tracking-tight">{name}</h3>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs font-semibold text-[#52695f]">
            <span>{car.year} · {car.id.toUpperCase()}</span>
            <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 capitalize ${tone}`}>
              <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />{status}
            </span>
          </div>
        </div>
      </div>
      <dl className="col-span-2 col-start-1 row-start-2 grid grid-cols-3 gap-2 rounded-xl bg-[#f4f7f5] px-3 py-2 md:col-span-1 md:col-start-2 md:row-start-1 md:bg-transparent md:p-0">
        {rates.map(([label, price]) => (
          <div key={label} className="min-w-0">
            <dt className="text-xs font-medium text-[#52695f]">{label}</dt>
            <dd className="mt-0.5 text-sm font-bold tabular-nums [overflow-wrap:anywhere]">{formatCurrency(price)}</dd>
          </div>
        ))}
      </dl>
      <div className="col-start-2 row-start-1 flex items-center gap-2 max-[380px]:flex-col max-[380px]:gap-1 md:col-start-3">
        <Link href={`/admin/vehicles/${encodeURIComponent(car.id)}`} aria-label={`Edit ${name}`}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#cedcd4] px-3 text-sm font-bold hover:border-[#102e26] hover:bg-[#f4f7f5] sm:px-4">
          <Pencil size={15} aria-hidden="true" /> <span className={canDelete ? "hidden sm:inline" : undefined}>Edit</span>
        </Link>
        {canDelete && <DeleteRecord kind="car" id={car.id} label={`${name} · ${car.id.toUpperCase()}`} compact />}
      </div>
    </li>
  );
}

export function Inventory({ cars, blockedIds, canDelete }: {
  cars: FleetCar[]; blockedIds: string[]; canDelete: boolean;
}) {
  const [query, setQuery] = useState("");
  const search = query.trim().toLowerCase();
  const matches = cars.filter(car =>
    `${car.brand} ${car.model} ${car.year} ${car.id}`.toLowerCase().includes(search));
  const blocked = new Set(blockedIds);

  return (
    <section aria-labelledby="inventory-heading" className="mb-10 overflow-hidden rounded-2xl border border-[#dce5df] bg-white">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#dce5df] p-4 sm:px-6">
        <div className="flex items-center gap-2.5">
          <h2 id="inventory-heading" className="text-xl font-extrabold tracking-tight">Inventory</h2>
          <span aria-live="polite" className="rounded-full bg-[#edf2ee] px-2.5 py-1 text-xs font-bold tabular-nums">
            {search ? `${matches.length} of ${cars.length}` : cars.length}
          </span>
        </div>
        <div className="flex min-h-11 w-full items-center gap-2 rounded-xl border border-[#becdc6] px-3 focus-within:border-[#102e26] sm:w-80">
          <Search size={17} aria-hidden="true" className="shrink-0 text-[#52695f]" />
          <input type="search" value={query} onChange={event => setQuery(event.target.value)}
            aria-label="Search fleet" placeholder="Search by car, year or ID"
            className="h-11 min-w-0 flex-1 text-base sm:text-sm [&::-webkit-search-cancel-button]:hidden" />
          {query && (
            <button aria-label="Clear search" className="grid size-9 place-items-center rounded-lg hover:bg-[#edf2ee]" onClick={() => setQuery("")}>
              <X size={17} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
      {matches.length > 0 ? (
        <ul className="divide-y divide-[#e5ece7]">
          {matches.map(car => <FleetRow key={car.id} car={car} blocked={blocked.has(car.id)} canDelete={canDelete} />)}
        </ul>
      ) : (
        <div className="px-4 py-12 text-center">
          <CarFront size={30} className="mx-auto mb-3 text-[#52695f]" aria-hidden="true" />
          <p className="font-bold">{cars.length ? "No cars match your search." : "Your fleet is empty."}</p>
          {cars.length ? (
            <button onClick={() => setQuery("")} className="mt-2 min-h-11 text-sm font-semibold underline">Show all cars</button>
          ) : <p className="mt-2 text-sm text-[#52695f]">Add your first car to set its rates and listing details.</p>}
        </div>
      )}
    </section>
  );
}
