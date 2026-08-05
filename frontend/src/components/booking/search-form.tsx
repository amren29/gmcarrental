"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Search, Info, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { LOCATIONS } from "@/lib/mock-data";

interface SearchFormProps {
  variant?: "hero" | "sticky";
  defaultValues?: {
    pickupLocation?: string;
    returnLocation?: string;
    pickupDate?: string;
    pickupTime?: string;
    returnDate?: string;
    returnTime?: string;
    driverAge?: string;
    licenseCountry?: string;
  };
}

const TIMES = Array.from({ length: 24 * 2 }, (_, i) => {
  const h = Math.floor(i / 2);
  const m = i % 2 === 0 ? "00" : "30";
  return `${String(h).padStart(2, "0")}:${m}`;
});

const COUNTRIES = ["Malaysia","Singapore","Indonesia","Thailand","Philippines","United Kingdom","United States","Australia","Japan","South Korea"];
const AGE_RANGES = ["18-25","26-29","30-65","66+"];

const tomorrow = new Date(Date.now() + 86400000).toISOString().split("T")[0];
const dayAfter  = new Date(Date.now() + 86400000 * 4).toISOString().split("T")[0];
const today     = new Date().toISOString().split("T")[0];

function fmt(dateStr: string, timeStr: string) {
  if (!dateStr) return "—";
  const d = new Date(dateStr + "T00:00:00");
  return `${d.getDate()} ${d.toLocaleString("en",{month:"short"})} ${d.getFullYear()} ${timeStr}`;
}
function calcDays(a: string, b: string) {
  if (!a || !b) return 1;
  return Math.max(1, Math.round((new Date(b).getTime() - new Date(a).getTime()) / 86400000));
}

function DateBlock({ label, date, time, minDate, onDateChange, onTimeChange }: {
  label: string; date: string; time: string; minDate?: string;
  onDateChange:(v:string)=>void; onTimeChange:(v:string)=>void;
}) {
  const [editing, setEditing] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  return (
    <div ref={ref} className="flex flex-col justify-center cursor-pointer select-none min-w-0"
      onClick={() => !editing && setEditing(true)}
      onBlur={e => { if (!ref.current?.contains(e.relatedTarget as Node)) setEditing(false); }}>
      <p className="text-xs text-slate-400 leading-none mb-1 whitespace-nowrap">{label}</p>
      {editing ? (
        <div className="flex gap-1 items-center">
          <input autoFocus type="date" value={date} min={minDate||today}
            onChange={e => onDateChange(e.target.value)}
            className="text-sm font-bold text-slate-900 bg-transparent border-b border-blue-500 outline-none w-32" />
          <select value={time} onChange={e => onTimeChange(e.target.value)}
            className="text-sm font-bold text-slate-900 bg-transparent outline-none cursor-pointer">
            {TIMES.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
      ) : (
        <p className="text-sm font-bold text-slate-900 whitespace-nowrap">{fmt(date, time)}</p>
      )}
    </div>
  );
}

export function SearchForm({ variant = "hero", defaultValues }: SearchFormProps) {
  const router = useRouter();
  const hasDistinctReturn = !!(defaultValues?.returnLocation && defaultValues.returnLocation !== defaultValues?.pickupLocation);
  const [diffReturn, setDiffReturn] = React.useState(hasDistinctReturn);
  const [form, setForm] = React.useState({
    pickupLocation:  defaultValues?.pickupLocation  || "",
    returnLocation:  defaultValues?.returnLocation  || defaultValues?.pickupLocation || "",
    pickupDate:      defaultValues?.pickupDate      || tomorrow,
    pickupTime:      defaultValues?.pickupTime      || "10:00",
    returnDate:      defaultValues?.returnDate      || dayAfter,
    returnTime:      defaultValues?.returnTime      || "10:00",
    licenseCountry:  defaultValues?.licenseCountry  || "Malaysia",
    driverAge:       defaultValues?.driverAge       || "30-65",
  });

  const set = (k: string, v: string) => setForm(p => ({ ...p, [k]: v }));
  const days = calcDays(form.pickupDate, form.returnDate);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    router.push(`/vehicles?${new URLSearchParams({
      pickup: form.pickupLocation,
      return: diffReturn ? form.returnLocation : form.pickupLocation,
      pickupDate: form.pickupDate, pickupTime: form.pickupTime,
      returnDate: form.returnDate, returnTime: form.returnTime,
    })}`);
  };

  /* ─────────────── STICKY variant ─────────────── */
  if (variant === "sticky") {
    return (
      <form onSubmit={handleSearch} className="w-full">
        <div className="flex items-center gap-0">
          {/* Pickup location */}
          <div className="flex-1 min-w-0">
            <input list="sp-pickup" value={form.pickupLocation}
              onChange={e => { set("pickupLocation", e.target.value); if (!diffReturn) set("returnLocation", e.target.value); }}
              placeholder="Pick-up location" required
              className="w-full px-4 py-2.5 bg-slate-100 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-blue-400 transition" />
            <datalist id="sp-pickup">{LOCATIONS.map(l=><option key={l.id} value={l.name}/>)}</datalist>
          </div>

          {/* Return location (only if different) */}
          {diffReturn && (
            <div className="flex-1 min-w-0 ml-2">
              <input list="sp-return" value={form.returnLocation}
                onChange={e => set("returnLocation", e.target.value)}
                placeholder="Drop-off location" required
                className="w-full px-4 py-2.5 bg-slate-100 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-orange-400 transition" />
              <datalist id="sp-return">{LOCATIONS.map(l=><option key={l.id} value={l.name}/>)}</datalist>
            </div>
          )}

          {/* Divider */}
          <div className="w-px h-8 bg-slate-200 mx-4 flex-shrink-0" />

          {/* Dates */}
          <div className="flex items-center gap-3 flex-shrink-0">
            <DateBlock label="Pick-up" date={form.pickupDate} time={form.pickupTime}
              minDate={today} onDateChange={v=>set("pickupDate",v)} onTimeChange={v=>set("pickupTime",v)} />
            <DateBlock label="Drop-off" date={form.returnDate} time={form.returnTime}
              minDate={form.pickupDate||today} onDateChange={v=>set("returnDate",v)} onTimeChange={v=>set("returnTime",v)} />
          </div>

          {/* Divider */}
          <div className="w-px h-8 bg-slate-200 mx-4 flex-shrink-0" />

          {/* Return to different location toggle */}
          <label className="flex items-center gap-1.5 cursor-pointer select-none flex-shrink-0 mr-4">
            <div onClick={() => setDiffReturn(!diffReturn)}
              className={cn("w-4 h-4 rounded flex items-center justify-center flex-shrink-0 transition-colors",
                diffReturn ? "bg-orange-500" : "border-2 border-slate-300")}>
              {diffReturn && (
                <svg width="8" height="6" viewBox="0 0 10 8" fill="none">
                  <path d="M1 4L3.5 6.5L9 1" stroke="white" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              )}
            </div>
            <span className="text-xs text-slate-600 whitespace-nowrap">Different return</span>
          </label>

          {/* Search */}
          <button type="submit"
            className="flex-shrink-0 flex items-center gap-2 px-6 py-2.5 bg-orange-500 hover:bg-orange-600 text-white font-bold text-sm rounded-xl transition-colors">
            <Search size={15}/> Search
          </button>
        </div>
      </form>
    );
  }

  /* ─────────────── HERO variant ─────────────── */
  return (
    <form onSubmit={handleSearch} className="w-full">
      <div className="rounded-2xl overflow-hidden bg-white shadow-2xl shadow-black/20">

        {/* Row 1 — checkbox */}
        <div className="px-5 pt-4 pb-3 border-b border-slate-100">
          <label className="flex items-center gap-2.5 cursor-pointer w-fit select-none">
            <div onClick={() => setDiffReturn(!diffReturn)}
              className={cn("w-5 h-5 rounded flex items-center justify-center flex-shrink-0 transition-colors",
                diffReturn ? "bg-orange-500" : "border-2 border-slate-300")}>
              {diffReturn && (
                <svg width="10" height="8" viewBox="0 0 10 8" fill="none">
                  <path d="M1 4L3.5 6.5L9 1" stroke="white" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              )}
            </div>
            <span className="text-sm font-medium text-slate-700">Return car to a different location</span>
          </label>
        </div>

        {/* Row 2 — main inputs */}
        <div className="flex flex-col lg:flex-row items-stretch gap-0 px-5 py-4">
          {/* Pickup location */}
          <div className="flex-1 min-w-0">
            <input list="hp-pickup" value={form.pickupLocation}
              onChange={e => { set("pickupLocation", e.target.value); if (!diffReturn) set("returnLocation", e.target.value); }}
              placeholder="Pick-up location" required
              className="w-full px-4 py-3.5 bg-slate-100 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-blue-400 transition" />
            <datalist id="hp-pickup">{LOCATIONS.map(l=><option key={l.id} value={l.name}/>)}</datalist>
          </div>

          {/* Dropoff location */}
          {diffReturn && (
            <div className="flex-1 min-w-0 mt-2 lg:mt-0 lg:ml-2">
              <input list="hp-return" value={form.returnLocation}
                onChange={e => set("returnLocation", e.target.value)}
                placeholder="Drop-off location" required
                className="w-full px-4 py-3.5 bg-slate-100 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-orange-400 transition" />
              <datalist id="hp-return">{LOCATIONS.map(l=><option key={l.id} value={l.name}/>)}</datalist>
            </div>
          )}

          <div className="hidden lg:block w-px bg-slate-200 mx-4 self-stretch" />

          {/* Dates */}
          <div className="flex items-center gap-3 mt-3 lg:mt-0 flex-shrink-0">
            <DateBlock label="Pick-up date & time" date={form.pickupDate} time={form.pickupTime}
              minDate={today} onDateChange={v=>set("pickupDate",v)} onTimeChange={v=>set("pickupTime",v)} />
            <div className="px-3 py-1.5 rounded-full border-2 border-blue-400 text-blue-600 text-xs font-semibold whitespace-nowrap flex-shrink-0">
              {days} {days===1?"day":"days"}
            </div>
            <DateBlock label="Drop-off date & time" date={form.returnDate} time={form.returnTime}
              minDate={form.pickupDate||today} onDateChange={v=>set("returnDate",v)} onTimeChange={v=>set("returnTime",v)} />
          </div>

          <div className="hidden lg:block w-px bg-slate-200 mx-4 self-stretch" />

          {/* Search */}
          <button type="submit"
            className="mt-3 lg:mt-0 flex-shrink-0 flex items-center justify-center gap-2 px-8 py-3.5 bg-orange-500 hover:bg-orange-600 text-white font-bold text-base rounded-xl transition-colors">
            <Search size={18}/> Search
          </button>
        </div>

        {/* Row 3 — bottom options */}
        <div className="px-5 pb-4 flex flex-wrap items-center gap-x-8 gap-y-2 border-t border-slate-100">
          <div className="flex items-center gap-1.5 text-sm text-slate-500">
            <span>License issued in</span><Info size={13} className="text-slate-400"/>
            <span className="text-slate-300 mx-0.5">:</span>
            <div className="relative flex items-center">
              <select value={form.licenseCountry} onChange={e=>set("licenseCountry",e.target.value)}
                className="appearance-none bg-transparent font-semibold text-slate-800 pr-5 outline-none cursor-pointer text-sm">
                {COUNTRIES.map(c=><option key={c} value={c}>{c}</option>)}
              </select>
              <ChevronDown size={13} className="text-slate-500 absolute right-0 pointer-events-none"/>
            </div>
          </div>
          <div className="flex items-center gap-1.5 text-sm text-slate-500">
            <span>Driver&apos;s age</span><Info size={13} className="text-slate-400"/>
            <span className="text-slate-300 mx-0.5">:</span>
            <div className="relative flex items-center">
              <select value={form.driverAge} onChange={e=>set("driverAge",e.target.value)}
                className="appearance-none bg-transparent font-semibold text-slate-800 pr-5 outline-none cursor-pointer text-sm">
                {AGE_RANGES.map(a=><option key={a} value={a}>Between {a}</option>)}
              </select>
              <ChevronDown size={13} className="text-slate-500 absolute right-0 pointer-events-none"/>
            </div>
          </div>
        </div>
      </div>
    </form>
  );
}
