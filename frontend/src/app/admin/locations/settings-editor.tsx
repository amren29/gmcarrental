"use client";

import { useState, type FormEvent } from "react";
import { Clock3, Headphones, Hotel, MapPin, Pencil, Plane, Plus, Train } from "lucide-react";
import type { Location } from "@/types";
import type { SiteSettings } from "@/lib/site-settings";
import { formatCurrency } from "@/lib/utils";
import { timeLabel } from "@/lib/format-trip";
import { TIME_SLOTS as times } from "@/lib/rental";
import { updateSettings } from "./actions";

const panel = "min-w-0 rounded-2xl border border-[#dce5df] bg-white";
const field = "mt-1.5 block h-11 w-full min-w-0 rounded-xl border border-[#becdc6] bg-white px-3 text-base font-medium";
const help = "text-sm font-medium leading-relaxed text-[#52695f]";
const button = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#d3fa62] px-4 text-sm font-extrabold hover:bg-[#c4ed48] disabled:opacity-50";
const secondary = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#dce5df] bg-white px-4 text-sm font-bold hover:bg-[#f4f7f5] disabled:opacity-50";

function openingHours(location?: Location) {
  if (!location) return ["08:00", "18:00"];
  if (location.operatingHours === "24 hours") return ["00:00", "00:00"];
  return location.operatingHours.split(/\s*[-–]\s*/).map(part =>
    times.find(value => timeLabel(value).toUpperCase() === part.toUpperCase()) ?? "");
}

function LocationFields({ location }: { location?: Location }) {
  const [open, close] = openingHours(location);
  return (
    <div className="grid min-w-0 gap-4 text-sm font-bold sm:grid-cols-2 [&>label]:min-w-0">
      <input name="kind" type="hidden" value="location" />
      <input name="id" type="hidden" value={location?.id ?? ""} />
      <label className="sm:col-span-2">Location name
        <input name="name" defaultValue={location?.name} maxLength={90} required className={field} />
      </label>
      <label>Location type
        <select className={field} name="type" defaultValue={location?.type ?? "city"}>
          <option value="city">City or town</option>
          <option value="airport">Airport</option>
          <option value="hotel">Hotel</option>
          <option value="station">Station</option>
        </select>
      </label>
      <label>City or town
        <input name="city" defaultValue={location?.city ?? "Sandakan"} maxLength={80} required className={field} />
      </label>
      <label className="sm:col-span-2">Address or meeting point
        <input name="address" defaultValue={location?.address} maxLength={180} required className={field} />
      </label>
      {(["open", "close"] as const).map(key => <label key={key}>{key === "open" ? "Opens" : "Closes"}
        <select name={key} defaultValue={key === "open" ? open : close} className={field} required>
          {times.map(value => <option key={value} value={value}>{timeLabel(value)}</option>)}
        </select>
      </label>)}
      <p className={help + " sm:col-span-2"}>Times are local to Sabah. Choose 12:00 am for both times to open 24 hours.</p>
      <label>Pickup fee (RM)
        <input name="pickupFee" type="number" inputMode="numeric" min={0} max={99999} step={1} required
          defaultValue={location?.pickupFee ?? 0} className={field} />
      </label>
      <label>Return fee (RM)
        <input name="returnFee" type="number" inputMode="numeric" min={0} max={99999} step={1} required
          defaultValue={location?.returnFee ?? 0} className={field} />
      </label>
      <p className={help + " sm:col-span-2"}>Each fee applies once, even when both stops are here. Enter 0 for a free pickup or return.</p>
      <label className="sm:col-span-2">Availability
        <select name="active" className={field} defaultValue={location?.active === false ? "no" : "yes"}>
          <option value="yes">Available for new bookings</option>
          <option value="no">Hidden from new bookings</option>
        </select>
      </label>
    </div>
  );
}

function LocationRow({ place, edit, disabled }: { place: Location; edit: () => void; disabled: boolean }) {
  const Icon = { airport: Plane, hotel: Hotel, city: MapPin, station: Train }[place.type];
  return (
    <div className="flex min-w-0 flex-wrap items-start gap-3 p-5 sm:p-6">
      <span className="hidden size-10 place-items-center rounded-xl bg-[#edf4ef] sm:grid"><Icon size={20} aria-hidden="true" /></span>
      <div className="min-w-0 flex-1 basis-44 wrap-anywhere">
        <h3 className="font-extrabold">{place.name}
          {place.active === false && <span className="ml-2 rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold">Hidden</span>}
        </h3>
        <p className={help + " mt-1"}>{place.address}</p>
        <p className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-[#52695f]">
          <Clock3 size={14} aria-hidden="true" />{place.operatingHours}
        </p>
        <p className="mt-2 text-sm font-bold">Pickup {formatCurrency(place.pickupFee ?? 0)} · Return {formatCurrency(place.returnFee ?? 0)}</p>
      </div>
      <button className={secondary} type="button" onClick={edit} disabled={disabled} aria-label={"Edit " + place.name}>
        <Pencil size={15} aria-hidden="true" /> Edit
      </button>
    </div>
  );
}

export function SettingsEditor({ settings }: { settings: SiteSettings }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ area: string; message: string; error: boolean } | null>(null);
  function edit(id: string | null) {
    setNotice(null);
    setEditing(id);
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const area = form.get("kind") === "contacts" ? "contacts" : String(form.get("id"));
    form.set("revision", String(settings.revision));
    setSaving(true);
    setNotice(null);
    try {
      const error = await updateSettings(form);
      if (error) return setNotice({ area, message: error, error: true });
      if (area !== "contacts") setEditing(null);
      const message = area === "contacts" ? "Customer service contacts saved." :
        area ? "Location updated." : "Location added. Assign cars to it in Fleet.";
      setNotice({ area, message, error: false });
    } catch {
      setNotice({ area, message: "Couldn’t confirm the save. Refresh to check the latest details.", error: true });
    } finally {
      setSaving(false);
    }
  }
  function feedback(area: string) {
    if (!notice || notice.area !== area) return null;
    return <p role={notice.error ? "alert" : "status"} className={"rounded-xl p-3 text-sm font-bold " +
      (notice.error ? "bg-amber-100 text-amber-950" : "bg-emerald-100 text-emerald-950")}>{notice.message}</p>;
  }
  function editor(place?: Location) {
    return (
      <form method="post" onSubmit={save} autoComplete="off" className="grid min-w-0 gap-4 bg-[#f4f7f5] p-5 sm:p-6">
        <h3 className="text-lg font-extrabold">{place ? "Edit location" : "New location"}</h3>
        <fieldset disabled={saving} className="min-w-0"><LocationFields location={place} /></fieldset>
        {feedback(place?.id ?? "")}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className={button} disabled={saving}>Save location</button>
          <button type="button" className={secondary} disabled={saving} onClick={() => edit(null)}>Cancel</button>
        </div>
      </form>
    );
  }
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_350px]">
      <section className={panel + " overflow-hidden"}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#dce5df] p-5 sm:p-6">
          <h2 className="text-xl font-extrabold tracking-tight">Pickup and return points</h2>
          <button type="button" className={button} disabled={saving || editing !== null} onClick={() => edit("")}>
            <Plus size={17} aria-hidden="true" /> Add location
          </button>
        </div>
        {editing === "" ? editor() : notice?.area === "" && <div className="px-5 pt-5">{feedback("")}</div>}
        <ul className="divide-y divide-[#dce5df]">
          {settings.locations.map(place => <li key={place.id}>
            {editing === place.id ? editor(place) : <>
              <LocationRow place={place} disabled={saving || editing !== null} edit={() => edit(place.id)} />
              {notice?.area === place.id && <div className="px-5 pb-5">{feedback(place.id)}</div>}
            </>}
          </li>)}
        </ul>
      </section>
      <form id="customer-service" method="post" onSubmit={save} autoComplete="off" className={panel + " grid scroll-mt-24 gap-4 p-5 sm:p-6"}>
        <h2 className="flex items-center gap-2 text-xl font-extrabold tracking-tight">
          <Headphones size={20} aria-hidden="true" /> Customer service
        </h2>
        <p className={help}>These details appear on the customer website. Leave a field blank to hide that contact option.</p>
        <fieldset disabled={saving} className="grid min-w-0 gap-4 text-sm font-bold">
          <input name="kind" type="hidden" value="contacts" />
          <label>Phone number
            <input name="phone" type="tel" maxLength={32} defaultValue={settings.phone} className={field} />
          </label>
          <label>WhatsApp number
            <input name="whatsapp" type="tel" maxLength={32} defaultValue={settings.whatsapp} className={field} />
          </label>
          <label>Email address
            <input name="email" type="email" maxLength={254} defaultValue={settings.email} className={field} />
          </label>
        </fieldset>
        {feedback("contacts")}
        <button type="submit" className={button} disabled={saving}>Save contacts</button>
      </form>
    </div>
  );
}
