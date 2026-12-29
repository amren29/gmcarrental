import { PickupLink } from "@/components/booking/pickup-link";
import { LockKeyhole, MapPin } from "lucide-react";
import type { EditBooking } from "@/lib/booking-edit";
import { extendReturnDate, malaysiaToday, movePickup, type Trip } from "@/lib/rental";

const field = "mt-1.5 block h-11 w-full min-w-0 max-w-full rounded-xl border border-[#becdc6] bg-white px-2 text-base font-medium disabled:bg-[#f4f7f5] disabled:text-[#52695f] disabled:opacity-100";

function atLeast(value: string, minimum: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < minimum) return minimum;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.valueOf()) && date.toISOString().startsWith(value) ? value : minimum;
}

export function EditTripFields({ trip, booking, change }: {
  trip: Trip;
  booking: EditBooking;
  change: (trip: Trip) => void;
}) {
  const active = booking.status === "active";
  const today = malaysiaToday();
  const earliestReturn = atLeast(trip.pickupDate, today);

  return (
    <div className="grid min-w-0 gap-4 text-sm font-bold text-[#102e26] sm:grid-cols-2">
      {(["pickup", "return"] as const).map(stop => {
        const pickup = stop === "pickup";
        const locked = pickup && active;
        const hours = pickup ? booking.pickupHours : booking.returnHours;
        const label = pickup ? "Pick-up" : "Return";
        const date = pickup ? "pickupDate" : "returnDate";
        const time = pickup ? "pickupTime" : "returnTime";
        return (
          <div key={stop} className="min-w-0">
            <div className="grid min-w-0 grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] gap-2">
              <label className="min-w-0">{label} date
                <input type="date" name={date} required disabled={locked} value={trip[date]} className={field}
                  min={locked ? undefined : pickup ? today : earliestReturn} max="9999-12-31"
                  onChange={event => change(pickup ? movePickup(trip, event.target.value) : { ...trip, returnDate: event.target.value })} />
              </label>
              <label className="min-w-0">{label} time
                <input type="time" name={time} required disabled={locked} value={trip[time]} className={field}
                  onChange={event => change({ ...trip, [time]: event.target.value })} />
              </label>
            </div>
            <p className="mt-2 flex items-start gap-1.5 text-xs font-medium leading-5 text-[#52695f]">
              <MapPin size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span className="wrap-anywhere">
                {pickup ? booking.pickupLocation : booking.returnLocation}
                {hours && <span className="block">{hours}</span>}
              </span>
            </p>
            <PickupLink pin={pickup ? trip.pickupPin : trip.returnPin} label={label} />
            {locked && (
              <p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-[#52695f]">
                <LockKeyhole size={14} aria-hidden="true" /> Pick-up locked for an active rental
              </p>
            )}
            {!pickup && (
              <div className="mt-3 flex flex-wrap gap-2">
                {[1, 3].map(days => {
                  const returnDate = extendReturnDate(trip.returnDate, days);
                  return (
                    <button key={days} type="button" disabled={!returnDate}
                      className="min-h-10 flex-1 rounded-xl border border-[#cedccf] bg-[#f4f8ee] px-3 text-sm font-bold hover:bg-[#d3fa62]"
                      onClick={() => change({ ...trip, returnDate })}>
                      {days === 1 ? "+1 day" : "+3 days"}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
