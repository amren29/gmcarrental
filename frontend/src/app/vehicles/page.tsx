"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { SlidersHorizontal, X, ChevronDown, LayoutGrid, List } from "lucide-react";
import { SearchForm } from "@/components/booking/search-form";
import { VehicleCard, VehicleCardSkeleton } from "@/components/vehicles/vehicle-card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { VEHICLES } from "@/lib/mock-data";
import { calcRentalDays, formatCurrency } from "@/lib/utils";
import type { Vehicle, VehicleCategory, FuelType, TransmissionType } from "@/types";
import { cn } from "@/lib/utils";

const CATEGORIES: { key: VehicleCategory; label: string }[] = [
  { key: "mini", label: "Mini" },
  { key: "economy", label: "Economy" },
  { key: "sedan", label: "Sedan" },
  { key: "suv", label: "SUV" },
  { key: "mpv", label: "MPV" },
  { key: "luxury", label: "Luxury" },
  { key: "van", label: "Van" },
];

const SORT_OPTIONS = [
  { value: "recommended", label: "Recommended" },
  { value: "price_asc", label: "Price: Low to High" },
  { value: "price_desc", label: "Price: High to Low" },
  { value: "rating", label: "Best Rating" },
];

function VehiclesContent() {
  const searchParams = useSearchParams();
  const [loading, setLoading] = React.useState(true);
  const [sidebarOpen, setSidebarOpen] = React.useState(false);
  const [sort, setSort] = React.useState("recommended");
  const [filters, setFilters] = React.useState({
    categories: searchParams.get("category") ? [searchParams.get("category") as VehicleCategory] : [] as VehicleCategory[],
    transmissions: [] as TransmissionType[],
    fuelTypes: [] as FuelType[],
    priceMin: 0,
    priceMax: 2000,
    freeCancellation: false,
    unlimitedMileage: false,
    instantConfirmation: false,
    airConditioning: false,
  });

  const pickupDate = searchParams.get("pickupDate") || "";
  const returnDate = searchParams.get("returnDate") || "";
  const days = pickupDate && returnDate ? calcRentalDays(pickupDate, returnDate) : 1;

  React.useEffect(() => {
    const timer = setTimeout(() => setLoading(false), 600);
    return () => clearTimeout(timer);
  }, []);

  const filtered = React.useMemo(() => {
    let result = [...VEHICLES];

    if (filters.categories.length > 0) {
      result = result.filter((v) => filters.categories.includes(v.category));
    }
    if (filters.transmissions.length > 0) {
      result = result.filter((v) => filters.transmissions.includes(v.transmission));
    }
    if (filters.fuelTypes.length > 0) {
      result = result.filter((v) => filters.fuelTypes.includes(v.fuelType));
    }
    result = result.filter((v) => v.dailyPrice >= filters.priceMin && v.dailyPrice <= filters.priceMax);
    if (filters.freeCancellation) result = result.filter((v) => v.freeCancellation);
    if (filters.unlimitedMileage) result = result.filter((v) => v.unlimitedMileage);
    if (filters.instantConfirmation) result = result.filter((v) => v.instantConfirmation);
    if (filters.airConditioning) result = result.filter((v) => v.airConditioning);

    switch (sort) {
      case "price_asc": result.sort((a, b) => a.dailyPrice - b.dailyPrice); break;
      case "price_desc": result.sort((a, b) => b.dailyPrice - a.dailyPrice); break;
      case "rating": result.sort((a, b) => b.rating - a.rating); break;
    }

    return result;
  }, [filters, sort]);

  const toggleCategory = (cat: VehicleCategory) => {
    setFilters((f) => ({
      ...f,
      categories: f.categories.includes(cat) ? f.categories.filter((c) => c !== cat) : [...f.categories, cat],
    }));
  };

  const toggleTransmission = (t: TransmissionType) => {
    setFilters((f) => ({
      ...f,
      transmissions: f.transmissions.includes(t) ? f.transmissions.filter((x) => x !== t) : [...f.transmissions, t],
    }));
  };

  const toggleFuel = (f: FuelType) => {
    setFilters((prev) => ({
      ...prev,
      fuelTypes: prev.fuelTypes.includes(f) ? prev.fuelTypes.filter((x) => x !== f) : [...prev.fuelTypes, f],
    }));
  };

  const clearAll = () => {
    setFilters({ categories: [], transmissions: [], fuelTypes: [], priceMin: 0, priceMax: 2000, freeCancellation: false, unlimitedMileage: false, instantConfirmation: false, airConditioning: false });
  };

  const activeFilterCount = filters.categories.length + filters.transmissions.length + filters.fuelTypes.length +
    (filters.freeCancellation ? 1 : 0) + (filters.unlimitedMileage ? 1 : 0) + (filters.instantConfirmation ? 1 : 0) + (filters.airConditioning ? 1 : 0);

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Sticky search bar */}
      <div className="sticky top-16 z-30 bg-white border-b border-slate-200 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3">
          <SearchForm
            key={searchParams.toString()}
            variant="sticky"
            defaultValues={{
              pickupLocation: searchParams.get("pickup") || "",
              returnLocation: searchParams.get("return") || searchParams.get("pickup") || "",
              pickupDate: searchParams.get("pickupDate") || "",
              pickupTime: searchParams.get("pickupTime") || "10:00",
              returnDate: searchParams.get("returnDate") || "",
              returnTime: searchParams.get("returnTime") || "10:00",
            }}
          />
        </div>
      </div>

      {/* Category pills */}
      <div className="bg-white border-b border-slate-100">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2 overflow-x-auto py-3 no-scrollbar">
            <button
              onClick={() => setFilters((f) => ({ ...f, categories: [] }))}
              className={cn(
                "flex-shrink-0 px-4 py-2 rounded-full text-sm font-medium transition-colors border",
                filters.categories.length === 0 ? "bg-blue-600 text-white border-blue-600" : "bg-white text-slate-600 border-slate-200 hover:border-blue-300"
              )}
            >
              All
            </button>
            {CATEGORIES.map(({ key, label }) => (
              <button
                key={key}
                onClick={() => toggleCategory(key)}
                className={cn(
                  "flex-shrink-0 px-4 py-2 rounded-full text-sm font-medium transition-colors border",
                  filters.categories.includes(key) ? "bg-blue-600 text-white border-blue-600" : "bg-white text-slate-600 border-slate-200 hover:border-blue-300"
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <div className="flex gap-6">
          {/* Sidebar */}
          <aside className={cn(
            "flex-shrink-0 w-64 transition-all",
            sidebarOpen
              ? "block fixed inset-y-0 left-0 z-50 bg-white w-80 overflow-y-auto p-6 shadow-xl"
              : "hidden lg:block lg:self-start lg:sticky lg:top-36 lg:max-h-[calc(100vh-9rem)] lg:overflow-y-auto"
          )}>
            {sidebarOpen && (
              <div className="flex items-center justify-between mb-6">
                <h3 className="font-bold text-slate-900">Filters</h3>
                <button onClick={() => setSidebarOpen(false)} className="p-2 hover:bg-slate-100 rounded-lg">
                  <X size={18} />
                </button>
              </div>
            )}

            {/* Price Range */}
            <div className="mb-6">
              <h4 className="font-semibold text-slate-800 mb-3 text-sm">Price Range / Day</h4>
              <div className="flex items-center gap-3 mb-3">
                <span className="text-sm font-medium text-blue-600">{formatCurrency(filters.priceMin)}</span>
                <span className="text-slate-400">—</span>
                <span className="text-sm font-medium text-blue-600">{formatCurrency(filters.priceMax)}</span>
              </div>
              <input type="range" min={0} max={2000} step={10} value={filters.priceMax}
                onChange={(e) => setFilters((f) => ({ ...f, priceMax: Number(e.target.value) }))}
                className="w-full accent-blue-600"
              />
            </div>

            {/* Transmission */}
            <FilterSection title="Transmission">
              {(["automatic", "manual"] as TransmissionType[]).map((t) => (
                <CheckOption key={t} checked={filters.transmissions.includes(t)} onChange={() => toggleTransmission(t)} label={t.charAt(0).toUpperCase() + t.slice(1)} />
              ))}
            </FilterSection>

            {/* Fuel Type */}
            <FilterSection title="Fuel Type">
              {(["petrol", "diesel", "hybrid", "electric"] as FuelType[]).map((f) => (
                <CheckOption key={f} checked={filters.fuelTypes.includes(f)} onChange={() => toggleFuel(f)} label={f.charAt(0).toUpperCase() + f.slice(1)} />
              ))}
            </FilterSection>

            {/* Features */}
            <FilterSection title="Features">
              <CheckOption checked={filters.freeCancellation} onChange={() => setFilters((f) => ({ ...f, freeCancellation: !f.freeCancellation }))} label="Free Cancellation" />
              <CheckOption checked={filters.unlimitedMileage} onChange={() => setFilters((f) => ({ ...f, unlimitedMileage: !f.unlimitedMileage }))} label="Unlimited Mileage" />
              <CheckOption checked={filters.instantConfirmation} onChange={() => setFilters((f) => ({ ...f, instantConfirmation: !f.instantConfirmation }))} label="Instant Confirmation" />
              <CheckOption checked={filters.airConditioning} onChange={() => setFilters((f) => ({ ...f, airConditioning: !f.airConditioning }))} label="Air Conditioning" />
            </FilterSection>

            {activeFilterCount > 0 && (
              <button onClick={clearAll} className="w-full mt-2 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-600 hover:bg-slate-50 font-medium transition-colors">
                Clear All Filters
              </button>
            )}
          </aside>

          {/* Overlay for mobile sidebar */}
          {sidebarOpen && <div className="fixed inset-0 bg-black/40 z-40 lg:hidden" onClick={() => setSidebarOpen(false)} />}

          {/* Results */}
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between mb-5 gap-3 flex-wrap">
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setSidebarOpen(true)}
                  className="lg:hidden flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium hover:bg-slate-50 transition-colors"
                >
                  <SlidersHorizontal size={16} />
                  Filters
                  {activeFilterCount > 0 && (
                    <span className="bg-blue-600 text-white text-xs font-bold w-5 h-5 rounded-full flex items-center justify-center">
                      {activeFilterCount}
                    </span>
                  )}
                </button>
                <p className="text-sm text-slate-500">
                  <span className="font-semibold text-slate-900">{filtered.length}</span> vehicles found
                  {days > 1 && <span className="ml-1">for {days} days</span>}
                </p>
              </div>
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value)}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
              >
                {SORT_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </div>

            {loading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
                {Array.from({ length: 6 }).map((_, i) => <VehicleCardSkeleton key={i} />)}
              </div>
            ) : filtered.length === 0 ? (
              <div className="text-center py-20">
                <div className="text-5xl mb-4">🚗</div>
                <h3 className="text-lg font-bold text-slate-900 mb-2">No vehicles found</h3>
                <p className="text-slate-500 mb-6">Try adjusting your filters or search dates.</p>
                <Button variant="outline" onClick={clearAll}>Clear All Filters</Button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
                {filtered.map((v, i) => (
                  <VehicleCard key={v.id} vehicle={v} days={days} index={i} />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function VehiclesPage() {
  return (
    <React.Suspense fallback={<div className="min-h-screen bg-slate-50 pt-16 flex items-center justify-center text-slate-500">Loading...</div>}>
      <VehiclesContent />
    </React.Suspense>
  );
}

function FilterSection({ title, children }: { title: string; children: React.ReactNode }) {
  const [open, setOpen] = React.useState(true);
  return (
    <div className="mb-6 pb-6 border-b border-slate-100">
      <button onClick={() => setOpen(!open)} className="flex items-center justify-between w-full mb-3">
        <h4 className="font-semibold text-slate-800 text-sm">{title}</h4>
        <ChevronDown size={14} className={cn("text-slate-400 transition-transform", open && "rotate-180")} />
      </button>
      {open && <div className="flex flex-col gap-2">{children}</div>}
    </div>
  );
}

function CheckOption({ checked, onChange, label }: { checked: boolean; onChange: () => void; label: string }) {
  return (
    <label className="flex items-center gap-2.5 cursor-pointer group">
      <input type="checkbox" checked={checked} onChange={onChange} className="w-4 h-4 rounded border-slate-300 accent-blue-600 cursor-pointer" />
      <span className="text-sm text-slate-600 group-hover:text-slate-900 transition-colors">{label}</span>
    </label>
  );
}
