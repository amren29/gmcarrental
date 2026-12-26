import Image from "next/image";
import Link from "next/link";
import { connection } from "next/server";
import { ArrowRight, MapPin } from "lucide-react";
import { SearchForm } from "@/components/booking/search-form";
import { VehicleCard } from "@/components/vehicles/vehicle-card";
import { RentalFaq } from "@/components/layout/rental-faq";
import { VEHICLES } from "@/lib/catalogue";
import { defaultTrip, malaysiaToday } from "@/lib/rental";

export default async function HomePage() {
  await connection();
  const now = new Date();
  const picks = ["v3", "v1", "v6", "v8"].flatMap(id => VEHICLES.filter(v => v.id === id && v.status === "available"));
  return (
    <>
      <section className="drive-hero">
        <Image src="/sabah-drive.png" alt="" fill sizes="(max-width: 639px) 200vw, 110vw" preload className="hero-image" />
        <div className="wrap">
          <div className="hero-text">
            <p className="eyebrow"><MapPin size={16} strokeWidth={2.5} />Kota Kinabalu, Sabah</p>
            <h1>Explore Sabah<br /><span>at your pace.</span></h1>
            <p className="intro">Pick up your rental car at KKIA or in the city.<br className="hidden sm:block" /> Choose your dates and request a car in minutes.</p>
          </div>
        </div>
      </section>
      <div className="wrap home-search" id="search">
        <SearchForm initial={defaultTrip(now)} today={malaysiaToday(now)} />
      </div>
      <section className="wrap fleet-preview">
        <div className="section-heading">
          <h2>Featured cars</h2>
          <Link className="text-link" href="/vehicles">View all cars <ArrowRight size={18} /></Link>
        </div>
        <div className="car-grid">{picks.map(vehicle => <VehicleCard key={vehicle.id} vehicle={vehicle} />)}</div>
        <p className="sample-note">Sample fleet, rates and pickup points. Vehicle images are illustrations.</p>
      </section>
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
