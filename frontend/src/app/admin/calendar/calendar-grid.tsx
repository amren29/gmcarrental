"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeftRight, Plus, RefreshCw, Search } from "lucide-react";
import type { CalendarEvent } from "@/lib/server/calendar";
import type { FleetCar } from "@/lib/fleet-fields";
import { VehiclePhoto } from "@/components/vehicles/vehicle-photo";
import { DayDetails } from "./day-details";
import { bookingLink, dailyState, kinds, type DailyState } from "./day-state";
import type { Period } from "./period";

type Props = { period: Period; cars: FleetCar[]; events: CalendarEvent[]; now: string; vehicleId?: string };
type Selection = { id: string; date: string };
const weekday = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" });
const cell = "flex min-h-16 w-full flex-col items-center justify-center gap-1 rounded-lg px-1.5 py-2 text-xs font-extrabold focus-visible:outline-offset-[-2px]";
const free = "bg-[#f0f8eb] text-[#33614d]";
const quiet = "bg-[#f5f7fc] text-[#60708a]";
const sticky = "sticky left-0 border-r border-[#e4eaf2] text-left shadow-[3px_0_6px_-4px_#202d4633]";

function DayCell({ car, day, open }: { car: FleetCar; day: DailyState; open: () => void }) {
  const name = car.brand + " " + car.model + " on " + day.date;
  const { main, relevant, status, entries, pending, time } = day;
  const held = main && kinds[main.kind];
  const last = entries.find(event => event.kind !== "pending");
  const label = held?.label ?? (status === "free" ? "Free" : status === "hidden" ? "Hidden" : last ? kinds[last.kind].label : "—");
  const tone = held?.tone ?? (status === "free" ? free : quiet);
  const secondary = relevant.length > 1 ? relevant.length + " events" : time || main?.label || (last ? "View history" : "");
  return (
    <td data-date={day.date} data-status={status} data-pending={pending} className="border-b border-[#e4eaf2] p-1 align-middle">
      {entries.length > 0 ? (
        <button className={`${cell} ${tone} hover:ring-2 hover:ring-inset hover:ring-current`} onClick={open}
          aria-label={"View " + name} aria-haspopup="dialog"
          title={entries.map(entry => kinds[entry.kind].label + " · " + entry.label).join("\n")}>
          <span>{label}</span>
          {secondary && <span className="block max-w-full truncate text-[11px] font-semibold tabular-nums">{secondary}</span>}
          {pending > 0 && <span className="rounded-full bg-[#f1e9ff] px-2 py-0.5 text-[11px] font-bold text-[#613c96]">{pending} pending</span>}
        </button>
      ) : status === "free" ? (
        <Link href={bookingLink(car.id, day.date)} prefetch={false} aria-label={"Book " + name}
          className={`${cell} ${free} group hover:bg-[#dfe7ff] hover:text-[#202d46]`}>
          <span className="inline-flex items-center gap-1"><Plus size={13} aria-hidden="true" /> Free</span>
        </Link>
      ) : <span className={`${cell} ${tone}`}>{label}</span>}
    </td>
  );
}

function CalendarTable({ period, cars, events, now, vehicleId }: Props) {
  const [selection, select] = useState<Selection | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const focusRow = useRef<HTMLTableRowElement>(null);
  const today = now.slice(0, 10);
  const days = period.dates.map((date, index) => ({
    date, until: period.dates[index + 1] ?? period.until,
    label: weekday.format(new Date(date + "T00:00:00Z")),
  }));
  // In month view bring the chosen date into view beside the sticky car column.
  useEffect(() => {
    const container = scroller.current;
    if (!container || period.view !== "month") return;
    const target = container.querySelector<HTMLElement>(`th[data-date="${period.date}"]`);
    const left = container.querySelector("th")?.offsetWidth ?? 0;
    if (target) container.scrollLeft = target.offsetLeft - left;
  }, [period.date, period.view]);

  // Keep the month column in place while centring the requested car below the sticky header.
  useEffect(() => {
    const row = focusRow.current;
    const container = scroller.current;
    if (!row || !container) return;
    const header = container.querySelector("thead")?.offsetHeight ?? 0;
    const top = row.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop;
    container.scrollTop = top - header - Math.max(0, (container.clientHeight - header - row.offsetHeight) / 2);
    const frames = [{ backgroundColor: "#dfe7ff" }, { backgroundColor: "#dfe7ff", offset: 0.55 }, { backgroundColor: "#fff" }];
    const highlights = [row, row.cells[0]].map(element => element.animate(frames, 2200));
    return () => highlights.forEach(animation => animation.cancel());
  }, [vehicleId]);

  const rows = cars.map(car => {
    const carEvents = events.filter(event => event.vehicleId === car.id);
    return {
      car,
      states: days.map(({ date, until }) => dailyState(carEvents, date, until, now, car.status !== "available")),
    };
  });
  const selectedRow = rows.find(row => row.car.id === selection?.id);
  const selectedDay = selectedRow?.states.find(day => day.date === selection?.date);

  return (
    <>
      <div ref={scroller} role="region" aria-label="Scrollable calendar" tabIndex={0}
        className="relative max-h-[68dvh] overflow-auto overscroll-x-contain border-t border-[#e4eaf2] focus-visible:outline-offset-[-3px]">
        <table aria-label="Vehicle availability" className="w-full table-fixed border-separate border-spacing-0"
          style={{ minWidth: 132 + days.length * 110 }}>
          <thead>
            <tr>
              <th scope="col" className={`${sticky} top-0 z-30 w-[132px] border-b bg-[#f5f7fc] px-3 text-sm font-bold lg:w-[218px] lg:px-5`}>
                Cars <span className="font-medium text-[#60708a]">({rows.length})</span>
              </th>
              {days.map(({ date, label }) => (
                <th key={date} scope="col" data-date={date} aria-current={date === today ? "date" : undefined}
                  className={`sticky top-0 z-20 border-b border-[#e4eaf2] py-2 text-center text-xs font-bold ${date === today ? "bg-[#202d46] text-white" : "bg-[#f5f7fc] text-[#60708a]"}`}>
                  <span>{date === today ? "Today" : label}</span>
                  <time dateTime={date} className={`mt-0.5 block text-lg font-extrabold ${date === today ? "text-[#c7d5ff]" : "text-[#202d46]"}`}>{Number(date.slice(8))}</time>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ car, states }) => (
              <tr key={car.id} ref={car.id === vehicleId ? focusRow : undefined}
                data-vehicle-id={car.id} className="hover:bg-[#f5f7fc]">
                <th scope="row" className={`${sticky} z-10 border-b bg-white px-3 py-2`}>
                  <Link href={"/admin/vehicles/" + encodeURIComponent(car.id)} className="flex items-center gap-2 hover:underline">
                    <span className="hidden h-10 w-14 shrink-0 items-center lg:flex"><VehiclePhoto vehicle={car} thumbnail /></span>
                    <span className="min-w-0 text-[13px] leading-tight font-extrabold [overflow-wrap:anywhere]">
                      {car.brand} {car.model}
                      <span className="mt-1 block text-[11px] font-semibold text-[#60708a]">{car.id.toUpperCase()}{car.status !== "available" && " · Hidden"}</span>
                    </span>
                  </Link>
                </th>
                {states.map(day => <DayCell key={day.date} car={car} day={day} open={() => select({ id: car.id, date: day.date })} />)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {selectedRow && selectedDay && <DayDetails car={selectedRow.car} day={selectedDay} dismiss={() => select(null)} />}
    </>
  );
}

export function CalendarGrid({ period, cars, events, now, vehicleId }: Props) {
  const [query, setQuery] = useState("");
  const router = useRouter();
  const [loading, transition] = useTransition();
  // Refresh when staff come back from another tab and while the calendar stays open.
  // The booking write always checks the current database, independent of this view.
  useEffect(() => {
    const update = () => {
      if (document.visibilityState === "visible") transition(() => router.refresh());
    };
    const timer = window.setInterval(update, 60_000);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [router, transition]);
  const search = query.trim().toLowerCase();
  const matches = cars.filter(car => [car.brand, car.model, car.id, car.year].join(" ").toLowerCase().includes(search));
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 pb-4 sm:px-6">
        <label className="flex h-11 w-full items-center gap-2 rounded-xl border border-[#ced8e6] px-3 sm:w-64">
          <Search size={16} aria-hidden="true" />
          <input type="search" value={query} onChange={event => setQuery(event.target.value)}
            aria-label="Search cars" placeholder="Search by car, year or ID" className="h-10 min-w-0 flex-1 text-base sm:text-sm" />
        </label>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-bold">
          <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-[#6aa878]" />Free</span>
          {(["confirmed", "active", "overdue", "blocked", "pending"] as const).map(kind => (
            <span className="flex items-center gap-1.5" key={kind}>
              <span className={"size-2.5 rounded-full " + (kind === "active" ? "bg-[#123e32]" : kinds[kind].bar)} />
              {kind === "pending" ? "Pending (no hold)" : kind === "blocked" ? "Maintenance / block" : kinds[kind].label}
            </span>
          ))}
        </div>
      </div>
      {matches.length > 0 ? <CalendarTable key={period.view + period.date} cars={matches} period={period}
        events={events} now={now} vehicleId={vehicleId} /> :
        <div className="border-y border-[#e4eaf2] py-10 text-center text-sm font-semibold">
          <p>{cars.length ? "No cars match your search." : "Your fleet is empty."}</p>
          {cars.length ? <button className="mt-3 underline" onClick={() => setQuery("")}>Clear search</button> :
            <Link href="/admin/vehicles/new" className="mt-3 inline-block underline">Add a car</Link>}
        </div>}
      <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-1 px-4 py-2 text-xs font-semibold text-[#60708a] sm:px-6">
        <span>Sabah time · Updated {now.slice(11)}</span>
        <span className={`flex items-center gap-1.5 ${period.view === "week" ? "lg:hidden" : ""}`}><ArrowLeftRight size={14} /> Scroll across for more days</span>
        <button onClick={() => transition(() => router.refresh())} disabled={loading} className="flex min-h-10 items-center gap-1.5 font-bold hover:underline">
          <RefreshCw size={14} aria-hidden="true" className={loading ? "animate-spin" : ""} /> Refresh
        </button>
      </div>
    </>
  );
}
