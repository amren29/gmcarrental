import { publicSettings } from "@/lib/server/locations";
import { SettingsProvider } from "@/components/site-settings";
import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { checkTrip } from "@/lib/check-trip";
import { publicFleet } from "@/lib/server/fleet";
import { FleetUnavailable } from "@/components/vehicles/fleet-unavailable";
import { tripQuery } from "@/lib/rental";
import { tripFromQuery, type Query } from "@/lib/trip-params";
import { RentalSteps } from "@/components/booking/rental-steps";
import { RequestForm } from "./request-form";

export const metadata = { title: "Request a car" };

export default async function BookingPage({ params, searchParams }: {
  params: Promise<{ vehicleId: string }>; searchParams: Promise<Query>;
}) {
  const { vehicleId } = await params;
  const [fleet, settings] = await Promise.all([publicFleet(), publicSettings()]).catch(() => [null, null] as const);
  if (!fleet || !settings) return <FleetUnavailable />;
  const vehicle = fleet.find(car => car.id === vehicleId);
  if (!vehicle) notFound();
  const trip = tripFromQuery(await searchParams, settings.locations);
  const { error } = await checkTrip(trip, vehicle, settings.locations);
  const query = tripQuery(trip);
  const carLink = "/vehicles/" + vehicle.id + "?" + query;
  return (
    <SettingsProvider settings={settings}>
      <div className="wrap pt-8 wrap-anywhere">
        <div className="mb-7 flex flex-wrap gap-4 items-center justify-between">
          <Link className="text-link" href={carLink}><ArrowLeft size={17} /> Back to {vehicle.brand} {vehicle.model}</Link>
          <RentalSteps step={3} />
        </div>
        {error ? (
          <div className="max-w-lg py-12">
            <h1 className="page-heading">Check your trip</h1>
            <p className="my-6" role="alert">{error}</p>
            <Link className="action dark" href={"/vehicles?" + query}>Back to cars</Link>
          </div>
        ) : <RequestForm key={vehicle.id + query} trip={trip} vehicle={vehicle} />}
      </div>
    </SettingsProvider>
  );
}
