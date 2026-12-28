import { saveHandover } from "@/lib/server/actions";
import type { StaffRequest } from "@/lib/server/requests";

export const localTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kuching", dateStyle: "medium", timeStyle: "short",
});

type BookingContext = {
  reference: string;
  referenceFilter: string;
  page: number;
  filter: string;
};

export function BookingFields({ context }: { context: BookingContext }) {
  return (
    <>
      <input type="hidden" name="reference" value={context.reference} />
      <input type="hidden" name="referenceFilter" value={context.referenceFilter} />
      <input type="hidden" name="filter" value={context.filter} />
      <input type="hidden" name="page" value={context.page} />
    </>
  );
}

const km = (value: number) => value.toLocaleString("en-GB") + " km";

export function HandoverHistory({ item }: { item: StaffRequest }) {
  if (!item.pickup) return null;
  return (
    <div className="mt-4 rounded-xl border border-[#e4eaf2] p-4">
      <div className="grid gap-4 sm:grid-cols-2">
        {[item.pickup, item.dropoff].map((record, index) => record && (
          <section key={index}>
            <h3 className="font-bold">{index === 0 ? "Picked up" : "Returned"}</h3>
            <time dateTime={record.at} className="text-[#60708a]">{localTime.format(new Date(record.at))}</time>
            <p className="mt-1 tabular-nums">{km(record.odometer)} · {record.fuel}% fuel</p>
            {record.notes && <p className="mt-1 whitespace-pre-wrap text-[#60708a]">{record.notes}</p>}
          </section>
        ))}
      </div>
      {item.dropoff && (
        <p className="mt-3 border-t border-[#e4eaf2] pt-3 font-semibold">
          Distance travelled · {km(item.dropoff.odometer - item.pickup.odometer)}
        </p>
      )}
    </div>
  );
}

const field = "mt-1 block min-h-11 w-full rounded-xl border border-[#ced8e6] bg-white px-3 py-2 text-base font-medium";

export function HandoverForm({ item, context, early }: {
  item: StaffRequest; context: BookingContext; early: boolean;
}) {
  const pickup = item.status === "confirmed";
  return (
    <details className="group mt-4 rounded-xl bg-[#f5f7fc]">
      <summary className="cursor-pointer rounded-xl bg-[#465fe9] text-white px-4 py-3 font-bold hover:bg-[#354ccd] group-open:rounded-b-none">
        {pickup ? "Check out" : "Check in"}
      </summary>
      <form action={saveHandover} className="space-y-4 p-4" aria-label={`Handover for ${item.reference}`}>
        <BookingFields context={context} />
        <input type="hidden" name="action" value={pickup ? "pickup" : "return"} />
        {pickup && early && (
          <div className="rounded-xl bg-amber-100 p-3 text-amber-950">
            <p>This handover is before the scheduled pick-up time. Recording it marks the car as out now.</p>
            <label className="mt-3 flex items-start gap-2 font-bold">
              <input type="checkbox" name="early" value="yes" required className="size-5 shrink-0 accent-[#465fe9]" />
              I confirm this early pick-up
            </label>
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="min-w-0 font-semibold">
            Odometer (km)
            <input className={field} type="number" name="odometer" inputMode="numeric"
              min={item.pickup?.odometer ?? 0} max={9999999} step={1} required />
          </label>
          <label className="min-w-0 font-semibold">
            Fuel (%)
            <input className={field} type="number" name="fuel" inputMode="numeric" min={0} max={100} step={1} required />
          </label>
        </div>
        <label className="block font-semibold">
          Condition notes
          <textarea name="notes" maxLength={1000} rows={2} placeholder="Optional. Note any damage or missing items." className={field} />
        </label>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[#60708a]">The handover time is recorded when you save.</p>
          <button className="min-h-11 w-full rounded-xl bg-[#202d46] px-5 font-bold text-white hover:bg-[#334463] sm:w-auto">
            {pickup ? "Record pick-up" : "Record return"}
          </button>
        </div>
      </form>
    </details>
  );
}
