import { publicSettings } from "@/lib/server/locations";
import { SettingsProvider } from "@/components/site-settings";
import { TripEditor } from "@/components/booking/trip-editor";
import { publicFleet } from "@/lib/server/fleet";
import { FleetUnavailable } from "@/components/vehicles/fleet-unavailable";
import { checkTrip } from "@/lib/check-trip";
import { supportsTrip, tripQuery } from "@/lib/rental";
import { tripFromQuery, type Query } from "@/lib/trip-params";
import { Fleet } from "./fleet";

export const metadata = { title: "Rental cars" };

export default async function VehiclesPage({ searchParams }: { searchParams: Promise<Query> }) {
  const params = await searchParams;
  const settings = await publicSettings().catch(() => null);
  if (!settings) return <FleetUnavailable />;
  const trip = tripFromQuery(params, settings.locations);
  const savedOnly = params.saved === "1";
  const [fleet, { error, unavailable, offline }] = await Promise.all([publicFleet().catch(() => null), checkTrip(trip, undefined, settings.locations)]);
  if (!fleet) return <FleetUnavailable />;
  const cars = fleet.filter(v => supportsTrip(v, trip) && !unavailable.includes(v.id));
  const category = typeof params.category === "string" ? params.category : "";
  return (
    <SettingsProvider settings={settings}>
      <TripEditor trip={trip} key={tripQuery(trip)} savedOnly={savedOnly} error={error}>
        {(!error || offline) && <Fleet key={category + savedOnly} vehicles={cars} trip={trip} savedOnly={savedOnly}
          emptyFleet={!fleet.length} category={category === "economy" && !fleet.some(v => v.category === "economy") ? "mini" : category} />}
      </TripEditor>
    </SettingsProvider>
  );
}
