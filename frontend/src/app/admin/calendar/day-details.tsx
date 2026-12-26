import { useEffect, useRef } from "react";
import Link from "next/link";
import { ArrowUpRight, CalendarSearch, X } from "lucide-react";
import { dayLabel } from "@/lib/format-trip";
import type { FleetCar } from "@/lib/fleet-fields";
import { bookingLink, kinds, type DailyState } from "./day-state";

function stamp(time: string) {
  return dayLabel(time.slice(0, 10)) + " · " + time.slice(11);
}

export function DayDetails({ car, day, dismiss }: { car: FleetCar; day: DailyState; dismiss: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);

  return (
    <dialog ref={ref} aria-labelledby="day-title" onClose={dismiss}
      className="fixed inset-0 m-auto max-h-[88dvh] w-[min(94vw,490px)] overflow-y-auto overscroll-contain rounded-2xl bg-white p-5 text-sm text-[#102e26] shadow-xl backdrop:bg-[#09211b]/55 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-bold text-[#52695f]">{dayLabel(day.date)} · Sabah time</p>
          <h2 id="day-title" className="mt-1 text-2xl font-extrabold tracking-tight [overflow-wrap:anywhere]">{car.brand} {car.model}</h2>
          <p className="mt-1 text-xs font-semibold">{car.year} · {car.id.toUpperCase()}{car.status !== "available" && " · Hidden"}</p>
        </div>
        <button type="button" className="grid size-11 shrink-0 place-items-center rounded-full bg-[#f4f7f5] hover:bg-[#e8f0eb]"
          aria-label="Close details" onClick={() => ref.current?.close()}><X size={20} /></button>
      </div>
      {day.openings.length > 0 && (
        <section className="mt-5 rounded-xl bg-[#f2f8e9] p-4">
          <h3 className="font-extrabold">Free times</h3>
          <p className="mt-1 font-semibold tabular-nums">{day.openings.join(" · ")}</p>
          <p className="mt-1 text-xs text-[#52695f]">Pickup and return must be within location opening hours.</p>
          <Link href={bookingLink(car.id, day.date)} className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#102e26] px-4 font-bold text-white hover:bg-[#244b40]">
            <CalendarSearch size={16} /> Check exact times
          </Link>
        </section>
      )}
      <ul className="mt-5 divide-y divide-[#dce5df] border-t border-[#dce5df]">
        {day.entries.map((item, index) => (
          <li key={item.reference ?? "block-" + index} className="py-4 last:pb-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`rounded-full px-3 py-1 text-xs font-bold ${kinds[item.kind].tone}`}>{kinds[item.kind].label}</span>
              <span className="text-xs font-bold text-[#52695f]">{item.source}</span>
            </div>
            <h3 className="mt-2 font-extrabold [overflow-wrap:anywhere]">{item.label}</h3>
            <p className="mt-1 text-xs font-medium leading-5 text-[#52695f]">{stamp(item.starts)} → {item.ends ? stamp(item.ends) : "Until returned"}</p>
            {item.kind === "pending" && <p className="mt-1 text-xs text-[#613c96]">This request does not reserve the car.</p>}
            <Link className="mt-1 inline-flex min-h-9 items-center gap-1.5 font-bold hover:underline"
              href={item.reference ? "/admin/bookings?reference=" + encodeURIComponent(item.reference) : "/admin/vehicles#maintenance"}>
              {item.reference ?? "Manage blocks"} <ArrowUpRight size={16} aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </dialog>
  );
}
