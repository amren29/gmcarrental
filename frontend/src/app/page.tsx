import { publicFleet } from "@/lib/server/fleet";
import { FleetUnavailable } from "@/components/vehicles/fleet-unavailable";
import { connection } from "next/server";
import { RentalHome } from "./rental-home";
import { RentalFaq } from "@/components/layout/rental-faq";
import { defaultTrip, malaysiaToday } from "@/lib/rental";

export default async function HomePage() {
  await connection();
  const vehicles = await publicFleet().catch(() => null);
  if (!vehicles) return <FleetUnavailable />;
  const now = new Date();
  return (
    <>
      <RentalHome vehicles={vehicles} initial={defaultTrip(now)} today={malaysiaToday(now)} />
      <section className="how-section">
        <div className="wrap">
          <h2>How it works</h2>
          <ol className="grid gap-9 md:grid-cols-3">
            {[
              ["Plan your trip", "Pick a location in Kota Kinabalu and set your dates and times."],
              ["Request a car", "Compare estimates, choose your extras and leave a number we can reach you on."],
              ["Get confirmation", "Our team checks your request and contacts you to arrange pickup. Track your request online."],
            ].map(([title, desc], i) => (
              <li key={title}><span>0{i + 1}</span><h3>{title}</h3><p>{desc}</p></li>
            ))}
          </ol>
        </div>
      </section>
      <section className="wrap faq-section">
        <h2>Frequently asked questions</h2>
        <div><RentalFaq /></div>
      </section>
    </>
  );
}
