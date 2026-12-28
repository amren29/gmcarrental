import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { connection } from "next/server";
import { publicFleet } from "@/lib/server/fleet";
import { publicSettings } from "@/lib/server/locations";
import { FleetUnavailable } from "@/components/vehicles/fleet-unavailable";
import { SettingsProvider } from "@/components/site-settings";
import { RentalHome } from "./rental-home";
import { CustomerService } from "@/components/layout/customer-service";
import { RentalFaq } from "@/components/layout/rental-faq";
import { defaultTrip, malaysiaToday } from "@/lib/rental";

export default async function HomePage() {
  await connection();
  const [vehicles, settings] = await Promise.all([publicFleet(), publicSettings()]).catch(() => [null, null] as const);
  if (!vehicles || !settings) return <FleetUnavailable />;
  const now = new Date();
  return (
    <>
      <SettingsProvider settings={settings}>
        <RentalHome vehicles={vehicles} initial={defaultTrip(now, settings.locations)} today={malaysiaToday(now)} />
      </SettingsProvider>
      <section className="how-section">
        <div className="wrap">
          <h2>How it works</h2>
          <ol className="grid gap-9 md:grid-cols-3">
            {[
              ["Plan your trip", "Choose your pickup and return points in Sandakan, then set your dates and times."],
              ["Request a car", "Compare prices, tell us where you’re going and why, then enter your phone number and email."],
              ["Confirm your booking", "Keep your reference. Our team will check availability and request your ID and driving licence by WhatsApp or email."],
            ].map(([title, desc], i) => (
              <li key={title}><span>0{i + 1}</span><h3>{title}</h3><p>{desc}</p></li>
            ))}
          </ol>
          <Link href="/terms" className="text-link mt-8 text-[#d3fa62]">
            Rental terms, fees and cancellations <ArrowRight size={17} aria-hidden="true" />
          </Link>
        </div>
      </section>
      <div className="wrap mb-12"><CustomerService contacts={settings} /></div>
      <section className="wrap faq-section">
        <h2>Frequently asked questions</h2>
        <div><RentalFaq /></div>
      </section>
    </>
  );
}
