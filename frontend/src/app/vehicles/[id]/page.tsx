import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Check, Fuel, Gauge, Snowflake } from "lucide-react";
import { TripEditor } from "@/components/booking/trip-editor";
import { RentalSteps } from "@/components/booking/rental-steps";
import { Summary } from "@/components/booking/summary";
import { VehiclePhoto } from "@/components/vehicles/vehicle-photo";
import { Specs } from "@/components/vehicles/vehicle-card";
import { VEHICLES } from "@/lib/catalogue";
import { checkTrip } from "@/lib/check-trip";
import { tripQuery, validateTrip } from "@/lib/rental";
import { tripFromQuery, type Query } from "@/lib/trip-params";
import { categories } from "@/lib/format-trip";
import { formatCurrency } from "@/lib/utils";

export const metadata = { title: "Car details" };

export default async function VehicleDetails({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<Query>;
}) {
  const { id } = await params;
  const vehicle = VEHICLES.find(v => v.id === id);
  if (!vehicle) notFound();
  const trip = tripFromQuery(await searchParams);
  const { error } = await checkTrip(trip, vehicle);
  const query = tripQuery(trip);
  return (
    <div className="wrap pt-8">
      <div className="mb-7 flex flex-wrap gap-4 items-center justify-between">
        <Link className="text-link" href={"/vehicles?" + query}><ArrowLeft size={17} /> Back to cars</Link>
        <RentalSteps step={2} />
      </div>
      <div className="detail-grid">
        <article>
          <div className="flex items-end justify-between gap-4 flex-wrap">
            <div><p className="text-sm font-bold mb-2">{categories[vehicle.category]} · {vehicle.year}</p>
              <h1 className="page-heading">{vehicle.brand} {vehicle.model}</h1>
            </div>
            <p><strong className="text-2xl font-extrabold tracking-tight">{formatCurrency(vehicle.dailyPrice)}</strong> / day</p>
          </div>
          <div className="detail-image"><VehiclePhoto vehicle={vehicle} eager /></div>
          <p className="text-xs text-[#586760] mt-2">Illustration of the model. Colour and trim may vary.</p>
          <div className="vehicle-features">
            <Specs vehicle={vehicle} />
            <ul className="car-specs">
              <li className="capitalize"><Fuel />{vehicle.fuelType}</li>
              <li><Gauge />{vehicle.unlimitedMileage ? "Unlimited mileage" : vehicle.mileage}</li>
              {vehicle.airConditioning && <li><Snowflake />Air conditioning</li>}
            </ul>
          </div>
          <p className="my-6 leading-7 text-[#52665c]">{vehicle.description}</p>
          <ul className="grid grid-cols-2 gap-3 text-sm font-semibold">
            {vehicle.features.map(feature => <li key={feature} className="flex gap-2 items-center"><Check className="shrink-0" size={16} />{feature}</li>)}
          </ul>
          <div className="flex flex-wrap gap-8 my-8 bg-[#f4f6f4] p-6 rounded-2xl">
            {[[1,vehicle.dailyPrice], [7,vehicle.weeklyPrice], [30,vehicle.monthlyPrice]].map(([days, rate]) =>
              <p key={days} className="text-sm">{days} {days === 1 ? "day" : "days"}<strong className="block text-xl font-extrabold">{formatCurrency(rate)}</strong></p>)}
          </div>
        </article>
        <TripEditor key={query} trip={trip} vehicleId={id}>
        {validateTrip(trip) ? <div className="summary">
          <h2>Update your trip</h2><p role="alert" className="field-error">{error}</p><Link href="#edit-trip" className="action dark mt-4">Edit trip</Link>
        </div> : <Summary vehicle={vehicle} trip={trip} error={error} />}
        </TripEditor>
      </div>
    </div>
  );
}
