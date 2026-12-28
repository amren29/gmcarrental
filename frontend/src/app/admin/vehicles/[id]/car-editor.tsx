"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { CarFront, Check, Fuel, Settings2, UsersRound } from "lucide-react";
import { useSettings } from "@/components/site-settings";
import { photoSource, type FleetCar, type FleetInput } from "@/lib/fleet-fields";
import { categories } from "@/lib/format-trip";
import { rentalCost } from "@/lib/rental";
import { cn, formatCurrency } from "@/lib/utils";
import { PhotoPicker, type Photo } from "./photo-picker";

const panel = "min-w-0 rounded-2xl border border-[#e4eaf2] bg-white p-5 sm:p-6";
const field = "mt-2 block h-11 w-full min-w-0 rounded-xl border border-[#ced8e6] bg-white px-3 text-base font-medium";
const longField = cn(field, "h-auto py-3");
const grid = "grid min-w-0 gap-4 text-sm font-bold sm:grid-cols-2";
const check = "size-4 shrink-0 accent-[#465fe9]";

function Specs({ car, year }: { car?: FleetCar; year: number }) {
  const [unlimited, setUnlimited] = useState(!car || car.unlimitedMileage || car.mileage === "unlimited");
  return (
    <section className={panel}>
      <h2 className="mb-5 text-xl font-extrabold tracking-tight">Specifications</h2>
      <div className={grid}>
        <label>Year<input name="year" type="number" min={1950} max={year + 1} defaultValue={car?.year ?? year} required className={field} /></label>
        <label>Category<select name="category" defaultValue={car?.category ?? "sedan"} className={field}>
          {Object.entries(categories).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
        <label>Transmission<select name="transmission" defaultValue={car?.transmission ?? "automatic"} className={field}>
          <option value="automatic">Automatic</option><option value="manual">Manual</option>
        </select></label>
        <label>Fuel type<select name="fuelType" defaultValue={car?.fuelType ?? "petrol"} className={field}>
          <option value="petrol">Petrol</option><option value="diesel">Diesel</option>
          <option value="hybrid">Hybrid</option><option value="electric">Electric</option>
        </select></label>
        <div className="grid grid-cols-3 gap-3 sm:col-span-2">
          <label>Seats<input name="seats" type="number" min={1} max={20} defaultValue={car?.seats ?? 5} required className={field} /></label>
          <label>Doors<input name="doors" type="number" min={1} max={8} defaultValue={car?.doors ?? 4} required className={field} /></label>
          <label>Bags<input name="luggage" type="number" min={0} max={20} defaultValue={car?.luggage ?? 2} required className={field} /></label>
        </div>
        <label className="flex min-h-9 items-center gap-2"><input className={check} name="airConditioning" type="checkbox" defaultChecked={car?.airConditioning ?? true} />Air conditioning</label>
        <label className="flex min-h-9 items-center gap-2"><input className={check} name="unlimitedMileage" type="checkbox" checked={unlimited} onChange={e => setUnlimited(e.target.checked)} />Unlimited mileage</label>
        {!unlimited && <label>Daily limit (km)<input name="limit" type="number" min={1} max={99999} required defaultValue={Number.parseInt(car?.mileage ?? "") || 300} className={field} /></label>}
      </div>
    </section>
  );
}

export function CarEditor({ car, year }: { car?: FleetCar; year: number }) {
  const { locations } = useSettings();
  const router = useRouter();
  const createKey = useRef("");
  const [photos, setPhotos] = useState<Photo[]>(() => car?.images.map(path => ({ path, src: photoSource(path, car.status) })) ?? []);
  const [preparing, setPreparing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [brand, setBrand] = useState(car?.brand ?? "");
  const [model, setModel] = useState(car?.model ?? "");
  const [daily, setDaily] = useState(car?.dailyPrice.toString() ?? "");
  const [weekly, setWeekly] = useState(car?.weeklyPrice.toString() ?? "");
  const [monthly, setMonthly] = useState(car?.monthlyPrice.toString() ?? "");
  const [listed, setListed] = useState(!car || car.status === "available");
  const [specs, setSpecs] = useState({
    transmission: car?.transmission ?? "automatic", fuelType: car?.fuelType ?? "petrol", seats: car?.seats ?? 5,
  });
  const title = [brand, model].join(" ").trim() || "Your car";
  const dailyPrice = Number(daily);
  const rateHint = (days: number) => dailyPrice > 0 ? String(days * dailyPrice) : "";
  const rates = { dailyPrice, weeklyPrice: Number(weekly) || dailyPrice * 7, monthlyPrice: Number(monthly) || dailyPrice * 30 };
  const week = rentalCost(rates, 7);
  const month = rentalCost(rates, 30);

  function updateSpecs(event: FormEvent<HTMLFormElement>) {
    const target = event.target;
    if (!(target instanceof HTMLInputElement || target instanceof HTMLSelectElement)) return;
    const { name, value } = target;
    if (name === "transmission" || name === "fuelType" || name === "seats") {
      setSpecs(previous => ({ ...previous, [name]: name === "seats" ? Number(value) : value }));
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || preparing) return;
    const data = new FormData(event.currentTarget);
    const text = (key: string) => String(data.get(key) ?? "").trim();
    const pickupLocations = data.getAll("pickupLocations").map(String);
    const features = [...new Set(text("features").split(/[,\n]/).map(item => item.trim()).filter(Boolean))];
    if (!brand.trim() || !model.trim()) return setMessage("Enter the car’s brand and model.");
    if (!pickupLocations.length) return setMessage("Select at least one pickup location.");
    if (features.length > 20 || features.some(item => item.length > 60)) {
      return setMessage("Use up to 20 features with 60 characters or fewer per feature.");
    }
    const { weeklyPrice, monthlyPrice } = rates;
    if (Math.max(weeklyPrice, monthlyPrice) > 999999) {
      return setMessage("Set weekly and monthly rates no higher than RM999,999.");
    }

    const body = new FormData();
    let count = 0;
    const images = photos.map(photo => {
      if ("path" in photo) return photo.path;
      body.append("photos", photo.file);
      return "upload:" + count++;
    });
    const unlimitedMileage = data.has("unlimitedMileage");
    const payload: FleetInput = {
      id: car?.id ?? "", revision: car?.revision ?? 0, brand: brand.trim(), model: model.trim(),
      year: Number(text("year")), category: text("category") as FleetInput["category"],
      transmission: text("transmission") as FleetInput["transmission"], fuelType: text("fuelType") as FleetInput["fuelType"],
      seats: Number(text("seats")), doors: Number(text("doors")), luggage: Number(text("luggage")),
      airConditioning: data.has("airConditioning"), unlimitedMileage,
      mileage: unlimitedMileage ? "unlimited" : text("limit") + "km/day",
      dailyPrice, weeklyPrice, monthlyPrice, deposit: Number(text("deposit")),
      description: text("description"), features, images, status: listed ? "available" : "inactive", pickupLocations,
    };
    // A retry after a lost response must refer to the same physical car.
    if (!car) createKey.current ||= crypto.randomUUID();
    body.set("payload", JSON.stringify(car ? payload : { ...payload, createKey: createKey.current }));
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch("/admin/vehicles/save", { method: "POST", body });
      if (response.redirected || response.status === 401) {
        setMessage("Your session expired. Sign in again, then retry your changes.");
      } else if (response.status === 413) {
        setMessage("The photos are too large to upload together. Try smaller photos.");
      } else {
        const result = await response.json();
        if (response.ok && typeof result.id === "string") {
          router.replace("/admin/vehicles?notice=saved");
          router.refresh();
          return;
        }
        setMessage(typeof result.error === "string" ? result.error : "Couldn’t save this car. Check the fields and try again.");
      }
    } catch {
      setMessage("Couldn’t verify the save. Check your fleet before trying again.");
    }
    setSaving(false);
  }

  return (
    <form onSubmit={save} onChange={updateSpecs} method="post" className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_330px]">
      <fieldset disabled={saving} className="grid min-w-0 gap-5">
        <section className={panel}>
          <h2 className="mb-5 text-xl font-extrabold tracking-tight">Car details</h2>
          <div className={grid}>
            <label>Brand<input name="brand" className={field} required maxLength={40} value={brand} onChange={e => setBrand(e.target.value)} placeholder="e.g. Perodua" /></label>
            <label>Model<input name="model" className={field} required maxLength={60} value={model} onChange={e => setModel(e.target.value)} placeholder="e.g. Myvi" /></label>
          </div>
          <div className="mt-6 border-t border-[#e4eaf2] pt-5">
            <PhotoPicker photos={photos} change={setPhotos} busy={preparing} onBusy={setPreparing} />
          </div>
        </section>

        <section className={panel}>
          <h2 className="text-xl font-extrabold tracking-tight">Rates and deposit</h2>
          <p className="mt-1 mb-5 text-sm text-[#60708a]">Use whole ringgit. Leave a package rate blank to use the daily rate for 7 or 30 days.</p>
          <div className={grid}>
            <label>Daily rate (RM)<input type="number" name="dailyPrice" min={1} max={999999} required className={field} value={daily} onChange={e => setDaily(e.target.value)} /></label>
            <label>Deposit (RM)<input type="number" name="deposit" min={0} max={999999} required className={field} defaultValue={car?.deposit ?? 0} /></label>
            <label>Weekly rate (RM)<input type="number" name="weeklyPrice" min={1} max={999999} className={field} value={weekly} onChange={e => setWeekly(e.target.value)} placeholder={rateHint(7)} /></label>
            <label>Monthly rate (RM)<input type="number" name="monthlyPrice" min={1} max={999999} className={field} value={monthly} onChange={e => setMonthly(e.target.value)} placeholder={rateHint(30)} /></label>
          </div>
          {dailyPrice > 0 && (week < rates.weeklyPrice || month < rates.monthlyPrice) && (
            <p role="status" className="mt-4 rounded-xl bg-[#f5f7fc] p-3 text-sm leading-relaxed">
              Customers get the lowest combination of rates. Your prices work out to <strong>{formatCurrency(week)}</strong> for 7 days
              and <strong>{formatCurrency(month)}</strong> for 30 days.
            </p>
          )}
        </section>
        <Specs car={car} year={year} />

        <section className={panel}>
          <h2 className="mb-5 text-xl font-extrabold tracking-tight">Listing details</h2>
          <div className="grid gap-4 text-sm font-bold">
            <label>Description<textarea name="description" rows={4} className={longField} maxLength={1000} defaultValue={car?.description} placeholder="What makes this car useful for travellers?" /></label>
            <label>Features<textarea name="features" rows={4} className={longField} defaultValue={car?.features.join("\n")} placeholder="Bluetooth, reverse camera, USB charging" aria-describedby="features-help" /></label>
            <p id="features-help" className="-mt-2 font-medium text-[#60708a]">Add up to 20 features, separated by commas or new lines.</p>
          </div>
        </section>

        <section className={panel}>
          <h2 className="text-xl font-extrabold tracking-tight">Pickup locations</h2>
          <p className="mt-1 mb-4 text-sm text-[#60708a]">Choose where customers can collect and return this car.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {locations.map(location => <label key={location.id} className="flex cursor-pointer items-center gap-3 rounded-xl border border-[#e4eaf2] px-3 py-4 text-sm font-semibold has-checked:border-[#788bde] has-checked:bg-[#eef3ff]">
              <input type="checkbox" className={check} name="pickupLocations" value={location.id} defaultChecked={car?.pickupLocations.includes(location.id) ?? true} />
              {location.name}
            </label>)}
          </div>
        </section>
      </fieldset>

      <aside className={panel + " lg:sticky lg:top-5"}>
        <h2 className="mb-4 text-lg font-extrabold tracking-tight">Listing preview</h2>
        <div className="relative grid aspect-[16/9] place-items-center overflow-hidden rounded-xl bg-[#f5f7fc]">
          {photos[0] ? <Image src={photos[0].src} alt={title} fill unoptimized className="object-contain" /> :
            <CarFront size={52} strokeWidth={1.25} className="text-[#60708a]" />}
        </div>
        <h3 className="mt-4 text-xl font-extrabold tracking-tight [overflow-wrap:anywhere]">{title}</h3>
        <div className="mt-2 flex flex-wrap items-center gap-3 text-xs font-semibold text-[#60708a]">
          <span className="flex items-center gap-1"><UsersRound size={15} />{specs.seats || "–"} seats</span>
          <span className="flex items-center gap-1"><Settings2 size={15} />{specs.transmission === "automatic" ? "Auto" : "Manual"}</span>
          <span className="flex items-center gap-1 capitalize"><Fuel size={15} />{specs.fuelType}</span>
        </div>
        <div className="mt-5 border-t border-[#e4eaf2] pt-4"><strong className="text-xl font-extrabold">{dailyPrice > 0 ? formatCurrency(dailyPrice) : "RM —"}</strong> / day</div>
        <label className="mt-5 flex cursor-pointer items-center gap-3 text-sm font-bold">
          <input type="checkbox" className={check} checked={listed} disabled={saving} onChange={e => setListed(e.target.checked)} />Show on website
        </label>
        <p className="mt-2 text-sm leading-relaxed text-[#60708a]">{listed ? "Customers can find this listing when the car is available." : "Only staff can see this listing. Existing bookings are unchanged."}</p>
        {message && <p role="alert" className="field-error">{message}</p>}
        <button type="submit" disabled={preparing || saving} className="action bg-[#465fe9] text-white hover:bg-[#354ccd] mt-5 w-full">
          <Check size={17} />{saving ? "Saving…" : "Save car"}
        </button>
        <Link href="/admin/vehicles" className="mt-2 block py-3 text-center text-sm font-bold hover:underline">Cancel</Link>
      </aside>
    </form>
  );
}
