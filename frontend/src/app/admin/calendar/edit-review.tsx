import { VehiclePhoto } from "@/components/vehicles/vehicle-photo";
import type { EditBooking, EditData, EditPreview } from "@/lib/booking-edit";
import { rentalCost } from "@/lib/rental";
import { formatCurrency } from "@/lib/utils";
import { TripFees } from "./journey";

const field = "mt-2 block h-11 w-full min-w-0 rounded-xl border border-[#becdc6] bg-white px-3 text-base font-medium";

type CarsProps = {
  data: EditData;
  vehicleId: string;
  days: number;
  preview?: EditPreview;
  choose: (id: string) => void;
};

export function EditCars({ data, vehicleId, days, preview, choose }: CarsProps) {
  const { cars, booking } = data;
  const locked = booking.status === "active";
  const original = cars.find(car => car.id === booking.vehicleId);
  const options = [...(original ? [original] : []), ...cars.filter(car => !locked && car !== original)];
  return (
    <section>
      <h3 className="text-base font-extrabold tracking-tight">{locked ? "Car on hire" : "Choose a car"}</h3>
      <p className="mt-1 mb-3 text-xs text-[#52695f]">{locked ? "The car is locked after pick-up." :
        "Rental amounts exclude fees, extras and the separate deposit."}</p>
      <div role="radiogroup" aria-label="Booking car" className="grid max-h-52 gap-2 overflow-y-auto overscroll-contain px-0.5 py-1">
        {options.map(car => {
          const name = car.brand + " " + car.model;
          const unavailable = preview?.unavailable.includes(car.id);
          const selected = vehicleId === car.id;
          const amount = selected ? preview?.quote?.rental : car !== original && preview ? rentalCost(car, days) : undefined;
          return (
            <label key={car.id} className="flex min-w-0 items-center gap-2 rounded-xl border border-[#dce5df] px-2.5 py-2.5 text-sm has-checked:border-[#547862] has-checked:bg-[#f2fbe2] has-enabled:cursor-pointer sm:gap-3">
              <input type="radio" name="vehicleId" value={car.id} checked={selected} onChange={() => choose(car.id)}
                disabled={locked || unavailable || !preview} aria-label={name + " · " + car.id.toUpperCase()} className="size-4 shrink-0 accent-[#102e26]" />
              <span className="hidden h-10 w-16 shrink-0 sm:block"><VehiclePhoto vehicle={car} thumbnail /></span>
              <span className="min-w-0 flex-1 font-extrabold wrap-anywhere">{name}
                <span className="mt-1 block text-xs font-medium text-[#52695f]">{car.id.toUpperCase()}{car === original && " · Current"}</span>
              </span>
              <span className="text-right text-xs font-bold">
                {amount !== undefined ? formatCurrency(amount) : formatCurrency(car.dailyPrice) + " / day"}
                {preview && <span className={"mt-1 block " + (unavailable ? "text-red-800" : "text-[#33614d]")}>
                  {unavailable ? "Unavailable" : "Available"}
                </span>}
              </span>
            </label>
          );
        })}
      </div>
    </section>
  );
}

type QuoteProps = {
  canReduce: boolean;
  booking: EditBooking;
  quote: EditBooking["quote"];
  rental: string;
  deposit: string;
  swap: boolean;
  setRental: (value: string) => void;
  setDeposit: (value: string) => void;
};

export function EditQuote({ canReduce, booking, quote, rental, deposit, swap, setRental, setDeposit }: QuoteProps) {
  const amount = rental === "" ? quote.rental : Number(rental);
  const security = deposit === "" ? quote.deposit : Number(deposit);
  const total = amount + quote.total - quote.rental;
  const difference = total - booking.quote.total;
  return (
    <section className="min-w-0 border-t border-[#dce5df] pt-4">
      <h3 className="text-base font-extrabold tracking-tight">Review the price · {quote.days} {quote.days === 1 ? "day" : "days"}</h3>
      <p className="mt-1 text-xs leading-5 text-[#52695f]">
        {swap ? "Switching cars uses the new car’s rates and deposit." : "The original price is adjusted for the change in rental days."}
        {" "}Leave fields blank to use the suggested amounts.
        {!canReduce && " Only the Super Admin can reduce these amounts."}
      </p>
      <div className="mt-3 grid grid-cols-2 gap-3 text-sm font-bold">
        <label className="min-w-0">Agreed rental (RM)
          <input type="number" min={canReduce ? 0 : quote.rental} max={9999999} step={1} inputMode="numeric" value={rental} placeholder={String(quote.rental)}
            className={field} onChange={event => setRental(event.target.value)} />
        </label>
        <label className="min-w-0">Deposit (RM)
          <input type="number" min={canReduce ? 0 : quote.deposit} max={999999} step={1} inputMode="numeric" value={deposit} placeholder={String(quote.deposit)}
            className={field} onChange={event => setDeposit(event.target.value)} />
        </label>
      </div>
      <dl aria-live="polite" className="mt-4 grid gap-2 rounded-xl bg-[#f4f7f5] p-4 text-sm tabular-nums [&>div]:flex [&>div]:justify-between [&>div]:gap-3 [&_dd]:shrink-0 [&_dd]:font-bold">
        <div><dt>Original total</dt><dd>{formatCurrency(booking.quote.total)}</dd></div>
        <div><dt>Revised rental</dt><dd>{formatCurrency(amount)}</dd></div>
        <div><dt className="wrap-anywhere">Extras{booking.extras.length > 0 && " · " + booking.extras.join(", ")}</dt><dd>{formatCurrency(quote.extras)}</dd></div>
        <TripFees quote={quote} />
        <div className="border-t border-[#cedccf] pt-2 text-base font-extrabold"><dt>New total</dt><dd>{formatCurrency(total)}</dd></div>
        {difference !== 0 && <div><dt>Change in total</dt><dd>{difference > 0 ? "+" : "−"}{formatCurrency(Math.abs(difference))}</dd></div>}
        <div><dt>Separate deposit</dt><dd>{formatCurrency(security)}</dd></div>
      </dl>
      <p className="mt-3 text-xs leading-5 text-[#52695f]">
        {booking.status === "pending" ? "Saving keeps this request pending." : "Saving updates the reservation immediately."} No message or payment is sent.
      </p>
    </section>
  );
}
