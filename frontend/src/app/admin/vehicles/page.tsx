import Link from "next/link";
import { CalendarDays, CalendarOff, Plus } from "lucide-react";
import { StaffHeader } from "@/app/admin/bookings/staff-header";
import { DeleteRecord, ListWorkspace } from "@/app/admin/cleanup/delete-record";
import { VehiclePhoto } from "@/components/vehicles/vehicle-photo";
import { dayLabel, timeLabel } from "@/lib/format-trip";
import { updateBlock } from "@/lib/server/block-actions";
import { listBlocks } from "@/lib/server/blocks";
import { database } from "@/lib/server/database";
import { listFleet } from "@/lib/server/fleet";
import { requireStaff } from "@/lib/server/staff";
import { Inventory } from "./inventory";

export const metadata = { title: "Fleet", robots: { index: false, follow: false } };

const messages = new Map([
  ["added", "Car added."],
  ["saved", "Car saved."],
  ["blocked", "Vehicle blocked. Customers cannot request it during this period."],
  ["released", "Block released. Customers can request this car again for the released dates."],
  ["invalid", "Choose a vehicle, enter a reason and check both times. The end must be after the start and still in the future."],
  ["conflict", "This period overlaps a rental or another block. Check the schedule before choosing different dates."],
  ["stale", "This block has expired or was already released."],
  ["offline", "The update could not be verified. Check the list before trying again."],
]);

const field = "block mt-2 h-12 w-full min-w-0 max-w-full rounded-xl border border-[#becdc6] bg-white px-3 text-base font-medium";

function localDate(value: string) {
  const [date, time] = value.split("T");
  return dayLabel(date) + " · " + timeLabel(time);
}

export default async function FleetPage({ searchParams }: { searchParams: Promise<{ notice?: string | string[] }> }) {
  const actor = await requireStaff();
  const canDelete = actor.id === "superadmin" && actor.role === "admin";
  const { notice } = await searchParams;
  const message = typeof notice === "string" ? messages.get(notice) : undefined;
  const success = notice === "blocked" || notice === "released" || notice === "added" || notice === "saved";
  const connection = database();
  const [cars, blocks] = await Promise.all([
    connection.then(db => listFleet(db)).catch(() => null),
    connection.then(listBlocks).catch(() => null),
  ]);
  const serverTime = new Date();
  const now = new Date(serverTime.getTime() + 8 * 3_600_000).toISOString().slice(0, 16);

  return (
    <ListWorkspace>
      <StaffHeader active="fleet" />
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-8 sm:py-12">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Fleet</h1>
          <Link href="/admin/vehicles/new" className="flex min-h-12 items-center gap-2 rounded-xl bg-[#d3fa62] px-5 text-sm font-bold hover:bg-[#c4ed48]">
            <Plus size={18} aria-hidden="true" /> Add car
          </Link>
        </div>
        <div className="mb-5 mt-2 flex flex-wrap items-center gap-x-6 text-sm font-bold">
          <a href="#maintenance" className="flex min-h-11 items-center gap-2 hover:underline">
            <CalendarOff size={17} aria-hidden="true" /> Manage blocks
          </a>
          <Link href="/admin/dashboard/schedule" className="flex min-h-11 items-center gap-2 hover:underline">
            <CalendarDays size={17} aria-hidden="true" /> View schedule
          </Link>
        </div>
        {message && <p role={success ? "status" : "alert"} className={`mb-5 rounded-xl p-4 text-sm font-semibold ${success ? "bg-emerald-100 text-emerald-950" : "bg-amber-100 text-amber-950"}`}>
          {message}
        </p>}
        {cars ? (
          <Inventory cars={cars} canDelete={canDelete} blockedIds={blocks?.filter(block => block.ongoing).map(block => block.vehicleId) ?? []} />
        ) : (
          <p role="alert" className="mb-8 rounded-xl bg-red-50 p-4 text-sm text-red-900">Couldn’t load the fleet. Refresh this page to try again.</p>
        )}
        <p id="maintenance" className="mb-5 max-w-2xl scroll-mt-5 text-sm leading-6 text-[#52695f]">
          Block a car for servicing or an offline booking. All times are local to Sabah.
        </p>
        <div className="grid items-start gap-7 lg:grid-cols-[2fr_3fr]">
          <form action={updateBlock} className="min-w-0 rounded-2xl border border-[#dce5df] bg-white p-5 sm:p-6">
            <h2 className="text-xl font-extrabold tracking-tight">Block a vehicle</h2>
            <input type="hidden" name="action" value="block" />
            <fieldset disabled={!blocks || !cars?.length} className="mt-5 grid min-w-0 gap-4 text-sm font-semibold disabled:opacity-60">
              <label className="min-w-0">Vehicle
                <select className={field} name="vehicleId" defaultValue="" required>
                  <option value="" disabled>Select a car</option>
                  {cars?.map(car => <option key={car.id} value={car.id}>{car.brand} {car.model} · {car.id.toUpperCase()}</option>)}
                </select>
              </label>
              <label className="min-w-0">Start
                <input className={field} type="datetime-local" name="starts" defaultValue={now} required />
              </label>
              <label className="min-w-0">End
                <input className={field} type="datetime-local" name="ends" min={now} required />
              </label>
              <label className="min-w-0">Reason
                <input className={field} name="reason" placeholder="Service or offline booking" required maxLength={160} />
              </label>
              <button className="mt-1 flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#d3fa62] px-4 font-bold hover:bg-[#c4ed48]">
                <CalendarOff size={17} /> Block vehicle
              </button>
            </fieldset>
          </form>
          <section className="min-w-0">
            <h2 className="mb-4 text-xl font-extrabold tracking-tight">Current and upcoming blocks</h2>
            {!blocks ? <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-900">Couldn’t load vehicle blocks. Refresh this page to try again.</p>
              : !blocks.length ? <p className="rounded-2xl border border-[#dce5df] bg-white p-6 text-sm text-[#52695f]">No active or upcoming blocks. Confirmed rentals appear on the schedule.</p>
              : blocks.map(block => {
                const car = cars?.find(vehicle => vehicle.id === block.vehicleId);
                return (
                  <article key={block.id} className="mb-4 rounded-2xl border border-[#dce5df] bg-white p-5 text-sm sm:p-6">
                    <div className="flex flex-wrap items-center gap-3">
                      {car && <div className="w-20"><VehiclePhoto vehicle={car} /></div>}
                      <h3 className="text-base font-extrabold">{car && car.brand + " " + car.model + " · "}{block.vehicleId.toUpperCase()}</h3>
                      <span className={`rounded-full px-3 py-1 text-xs font-bold sm:ml-auto ${block.ongoing ? "bg-amber-100 text-amber-950" : "bg-[#edf2ee]"}`}>
                        {block.ongoing ? "In progress" : "Upcoming"}
                      </span>
                    </div>
                    <p className="mt-4 font-bold [overflow-wrap:anywhere]">{block.reason}</p>
                    <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                      <div><dt className="text-xs text-[#52695f]">Start</dt><dd>{localDate(block.starts)}</dd></div>
                      <div><dt className="text-xs text-[#52695f]">End</dt><dd>{localDate(block.ends)}</dd></div>
                    </dl>
                    {canDelete ? (
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#e5ece7] pt-3">
                        <span className="text-xs text-[#52695f]">Deleting this block releases its dates.</span>
                        <DeleteRecord kind="block" id={block.id} label={`${block.vehicleId.toUpperCase()} · ${block.reason}`} />
                      </div>
                    ) : (
                      <details className="mt-4 border-t border-[#e5ece7] pt-1">
                        <summary className="cursor-pointer py-3 font-semibold">Release block</summary>
                        <form action={updateBlock}>
                          <input type="hidden" name="action" value="release" />
                          <input type="hidden" name="id" value={block.id} />
                          <p className="mb-3 text-[#52695f]">Release these dates for new rental requests?</p>
                          <button className="min-h-11 rounded-xl bg-[#102e26] px-5 font-semibold text-white hover:bg-[#244b40]">Confirm release</button>
                        </form>
                      </details>
                    )}
                  </article>
                );
              })}
          </section>
        </div>
      </main>
    </ListWorkspace>
  );
}
