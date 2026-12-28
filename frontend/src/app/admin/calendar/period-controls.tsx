"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRouter } from "next/navigation";
import type { Period } from "./period";

const arrow = "grid size-11 shrink-0 place-items-center rounded-xl border border-[#e4eaf2] hover:bg-[#f5f7fc]";

export function PeriodControls({ period, today }: { period: Period; today: string }) {
  const router = useRouter();
  function navigate(date: string, view = period.view) {
    if (!date) return;
    const query = new URLSearchParams({ date, view });
    router.push(`/admin/calendar?${query}`, { scroll: false });
  }

  return (
    <div className="flex w-full flex-wrap items-center gap-x-1.5 gap-y-3 bg-white text-sm font-bold text-[#202d46] sm:gap-x-4">
      <h2 aria-live="polite" className="w-full text-xl font-extrabold tracking-tight sm:mr-auto sm:w-auto sm:text-2xl">
        {period.label}
      </h2>
      <div className="contents items-center gap-1.5 sm:flex">
        <button type="button" aria-label="Previous period" className={arrow}
          disabled={period.previous === period.date} onClick={() => navigate(period.previous)}>
          <ChevronLeft size={18} aria-hidden="true" />
        </button>
        <button type="button" className="h-11 rounded-xl border border-[#e4eaf2] px-3 hover:bg-[#f5f7fc] max-sm:order-3"
          onClick={() => navigate(today)}>Today</button>
        <button type="button" aria-label="Next period" className={arrow + " max-sm:order-2"}
          disabled={period.next === period.date} onClick={() => navigate(period.next)}>
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      </div>
      <input key={period.date} type="date" aria-label="Calendar date" defaultValue={period.date}
        min="0001-01-01" max={period.view === "week" ? "9999-12-24" : "9999-11-30"}
        onChange={event => navigate(event.currentTarget.value)}
        className="h-11 min-w-0 max-w-full rounded-xl border border-[#ced8e6] bg-white px-3 text-base font-semibold max-sm:order-4 max-sm:w-38 max-sm:grow sm:text-sm" />
      <div role="group" aria-label="Calendar view" className="flex rounded-xl bg-[#eef3ff] p-1 max-sm:order-1 max-sm:grow">
        {(["week", "month"] as const).map(view => (
          <button key={view} type="button" aria-pressed={period.view === view}
            onClick={() => navigate(period.date, view)}
            className="min-h-10 flex-1 whitespace-nowrap rounded-lg px-2 hover:bg-white aria-pressed:bg-[#465fe9] aria-pressed:text-white aria-pressed:hover:bg-[#354ccd] sm:px-4">
            {view === "week" ? "7 days" : "Month"}
          </button>
        ))}
      </div>
    </div>
  );
}
