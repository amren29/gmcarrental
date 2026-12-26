import { SearchForm } from "@/components/booking/search-form";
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
    <>
      <div className="bg-[#f3f6f2] py-8 sm:py-11">
        <div className="wrap">
          <h1 className="page-heading mb-6">{savedOnly ? "Saved cars" : "Our fleet"}</h1>
          <SearchForm key={tripQuery(trip)} initial={trip} target={savedOnly ? "/vehicles?saved=1" : "/vehicles"} />
          {error && <p className="field-error" role="alert">{error}</p>}
        </div>
      </div>
      {(!error || offline) && <Fleet key={category + savedOnly} vehicles={cars} trip={trip} savedOnly={savedOnly}
        category={category === "economy" ? "mini" : category} />}
    </>
  );
}
