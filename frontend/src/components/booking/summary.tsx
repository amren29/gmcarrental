import Link from "next/link";
import { ArrowRight, Pencil } from "lucide-react";
import { estimate, tripQuery, type Trip } from "@/lib/rental";
import { formatCurrency } from "@/lib/utils";
import { tripLines } from "@/lib/format-trip";
import type { Vehicle } from "@/types";
import { VehiclePhoto } from "../vehicles/vehicle-photo";

export function Summary({ vehicle, trip, extras, error, onEdit }: {
  vehicle: Vehicle; trip: Trip; extras?: string[]; error?: string | null;
  onEdit?: (event: { preventDefault: () => void }) => void;
}) {
  const quote = estimate(vehicle, trip, extras);
  const query = tripQuery(trip);
  return (
    <aside className="summary">
      {extras && <div className="flex items-center gap-4 mb-6">
        <div className="w-[35%]"><VehiclePhoto vehicle={vehicle} /></div>
        <div><p className="font-extrabold text-xl tracking-tight">{vehicle.brand} {vehicle.model}</p>
          <Link className="text-sm underline underline-offset-4" href={"/vehicles?" + query} onNavigate={onEdit}>Change car</Link>
        </div>
      </div>}
      <div className="flex items-center justify-between mb-4">
        <h2>Your trip</h2>
        <Link className="text-link" onNavigate={onEdit} href={extras ? "/vehicles/" + vehicle.id + "?" + query + "#edit-trip" : "#edit-trip"}>
          <Pencil size={14} /> Edit trip
        </Link>
      </div>
      <dl>
        {tripLines(trip).map(stop => <div className="stop" key={stop.label}>
          <dt>{stop.label}</dt>
          <dd>{stop.place}<br />{stop.date} · {stop.time}</dd>
        </div>)}
      </dl>
      <dl className="totals">
        <div><dt>Rental · {quote.days} {quote.days === 1 ? "day" : "days"}</dt><dd>{formatCurrency(quote.rental)}</dd></div>
        {quote.extras > 0 && <div><dt>Extras</dt><dd>{formatCurrency(quote.extras)}</dd></div>}
        <div className="total"><dt>Estimated total</dt><dd>{formatCurrency(quote.total)}</dd></div>
        <div><dt>Separate deposit</dt><dd>{formatCurrency(quote.deposit)}</dd></div>
      </dl>
      {error && <p className="field-error" role="alert">{error}</p>}
      {!extras && !error && <Link className="action lime w-full mt-6" href={"/booking/" + vehicle.id + "?" + query}>
        Request this car <ArrowRight size={18} /></Link>}
      <p className="sample-note">Sample rates. Staff will confirm the price and availability before pickup. No payment is taken online.</p>
    </aside>
  );
}
