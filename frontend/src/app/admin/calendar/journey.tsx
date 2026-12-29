import { requiresOutside, needsAreaReview } from "@/lib/travel-area";
import type { EditBooking } from "@/lib/booking-edit";
import { OUTSIDE_DAILY_FEE } from "@/lib/rental";
import { formatCurrency } from "@/lib/utils";
import { field, grid } from "./new/trip-fields";

export type Journey = { destination: string; purpose: string; outsideSandakan: boolean };

export function pricedJourney(value: Journey, locked = false): Journey {
  return !locked && requiresOutside(value.destination) ? { ...value, outsideSandakan: true } : value;
}

export function JourneyFields({ value, change, days, locked }: {
  value: Journey; change: (next: Journey) => void; days: number; locked?: boolean;
}) {
  const automatic = !locked && requiresOutside(value.destination);
  const outside = automatic || value.outsideSandakan;
  return (
    <fieldset disabled={locked} className={grid + " disabled:text-[#52695f]"}>
      <label>Destination (optional)
        <input name="destination" value={value.destination} minLength={2} maxLength={120} className={field}
          onChange={event => change({ ...value, destination: event.target.value })} />
      </label>
      <label>Rental purpose (optional)
        <input name="purpose" value={value.purpose} minLength={2} maxLength={120} className={field}
          onChange={event => change({ ...value, purpose: event.target.value })} />
      </label>
      <div className="sm:col-span-2">
        <label className="flex min-h-10 items-center gap-2">
          <input type="checkbox" checked={outside} disabled={automatic} className="size-5 shrink-0 accent-[#102e26]"
            onChange={event => change({ ...value, outsideSandakan: event.target.checked })} />
          Travel outside Sandakan
        </label>
        {automatic && <p role="status" className="mb-1 text-sm font-bold">Outside Sandakan is selected for this destination.</p>}
        {!locked && !automatic && needsAreaReview(value) && <p className="mb-1 text-sm font-bold text-amber-900">Check with the customer that every stop is within Sandakan.</p>}
        <p className="text-xs font-medium leading-5 text-[#52695f]">
          Trips outside Sandakan cost an extra {formatCurrency(OUTSIDE_DAILY_FEE)} per rental day and require at least 2 rental days.
        </p>
        {outside && days < 2 && <p role="alert" className="field-error">
          Extend the rental to at least 2 days for travel outside Sandakan.
        </p>}
      </div>
    </fieldset>
  );
}

export function TripFees({ quote }: { quote: EditBooking["quote"] }) {
  return (
    <>
      {!!quote.pickupFee && <div><dt>Pick-up fee</dt><dd>{formatCurrency(quote.pickupFee)}</dd></div>}
      {!!quote.returnFee && <div><dt>Return fee</dt><dd>{formatCurrency(quote.returnFee)}</dd></div>}
      {!!quote.outsideFee && <div><dt>Outside Sandakan · {quote.days} {quote.days === 1 ? "day" : "days"}</dt><dd>{formatCurrency(quote.outsideFee)}</dd></div>}
    </>
  );
}
