import { publicSettings } from "@/lib/server/locations";
import { SettingsProvider } from "@/components/site-settings";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Check, Fuel, Gauge, Snowflake } from "lucide-react";
import { RentalSteps } from "@/components/booking/rental-steps";
import { Summary } from "@/components/booking/summary";
import { VehicleGallery } from "@/components/vehicles/vehicle-gallery";
import { Specs } from "@/components/vehicles/vehicle-card";
import { publicFleet } from "@/lib/server/fleet";
import { FleetUnavailable } from "@/components/vehicles/fleet-unavailable";
import { checkTrip } from "@/lib/check-trip";
import { rentalCost, tripQuery, validateTrip } from "@/lib/rental";
import { tripFromQuery, type Query } from "@/lib/trip-params";
import { categories } from "@/lib/format-trip";
import { formatCurrency } from "@/lib/utils";

export const metadata = { title: "Car details" };

export default async function VehicleDetails({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<Query>;
}) {
  const { id } = await params;
  const [fleet, settings] = await Promise.all([publicFleet(), publicSettings()]).catch(() => [null, null] as const);
  if (!fleet || !settings) return <FleetUnavailable />;
  const vehicle = fleet.find(v => v.id === id);
  if (!vehicle) notFound();
  const trip = tripFromQuery(await searchParams, settings.locations);
  const { error } = await checkTrip(trip, vehicle, settings.locations);
  const query = tripQuery(trip);
  return (
    <SettingsProvider settings={settings}>
      <div className="wrap pt-8">
        <div className="mb-7 flex flex-wrap gap-4 items-center justify-between">
          <Link className="text-link" href={"/vehicles?" + query}><ArrowLeft size={17} /> Back to cars</Link>
          <RentalSteps step={2} />
        </div>
        <div className="detail-grid">
          <article className="min-w-0 wrap-anywhere">
            <div className="flex items-end justify-between gap-4 flex-wrap">
              <div><p className="text-sm font-bold mb-2">{categories[vehicle.category]} · {vehicle.year}</p>
                <h1 className="page-heading">{vehicle.brand} {vehicle.model}</h1>
              </div>
              <p><strong className="text-2xl font-extrabold tracking-tight">{formatCurrency(vehicle.dailyPrice)}</strong> / day</p>
            </div>
            <VehicleGallery key={vehicle.id + "-" + vehicle.revision} vehicle={vehicle} />
            <div className="vehicle-features">
              <Specs vehicle={vehicle} />
              <ul className="car-specs">
                <li className="capitalize"><Fuel />{vehicle.fuelType}</li>
                <li><Gauge />{vehicle.unlimitedMileage ? "Unlimited mileage" : vehicle.mileage}</li>
                {vehicle.airConditioning && <li><Snowflake />Air conditioning</li>}
              </ul>
            </div>
            {vehicle.description && <p className="my-6 leading-7 text-[#52665c]">{vehicle.description}</p>}
            <ul className="grid grid-cols-2 gap-3 text-sm font-semibold">
              {vehicle.features.map(feature => <li key={feature} className="flex gap-2 items-center"><Check className="shrink-0" size={16} />{feature}</li>)}
            </ul>
            <div className="flex flex-wrap gap-8 my-8 bg-[#f4f6f4] p-6 rounded-2xl">
              {[1, 7, 30].map(days =>
                <p key={days} className="text-sm">{days} {days === 1 ? "day" : "days"}<strong className="block text-xl font-extrabold">{formatCurrency(rentalCost(vehicle, days))}</strong></p>)}
            </div>
          </article>
          <div className="review-side">
            {validateTrip(trip, new Date(), false, settings.locations) ? (
              <aside className="summary">
                <h2>Check your search</h2>
                <p role="alert" className="field-error">{error}</p>
                <Link href={"/vehicles?" + query} className="action dark mt-4">Change search</Link>
              </aside>
            ) : <Summary vehicle={vehicle} trip={trip} error={error} />}
          </div>
        </div>
      </div>
    </SettingsProvider>
  );
}
