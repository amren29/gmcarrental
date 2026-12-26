import { TripEditor } from "@/components/booking/trip-editor";
import { VEHICLES } from "@/lib/catalogue";
import { checkTrip } from "@/lib/check-trip";
import { supportsTrip, tripQuery } from "@/lib/rental";
import { tripFromQuery, type Query } from "@/lib/trip-params";
import { Fleet } from "./fleet";

export const metadata = { title: "Our fleet" };

export default async function VehiclesPage({ searchParams }: { searchParams: Promise<Query> }) {
  const params = await searchParams;
  const trip = tripFromQuery(params);
  const savedOnly = params.saved === "1";
  const { error, unavailable, offline } = await checkTrip(trip);
  const cars = VEHICLES.filter(v => supportsTrip(v, trip) && !unavailable.includes(v.id));
  const category = typeof params.category === "string" ? params.category : "";
  return (
    <TripEditor trip={trip} key={tripQuery(trip)} savedOnly={savedOnly} error={error}>
      {(!error || offline) && <Fleet key={category + savedOnly} vehicles={cars} trip={trip} savedOnly={savedOnly}
        category={category === "economy" ? "mini" : category} />}
    </TripEditor>
  );
}
