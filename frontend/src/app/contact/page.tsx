import Link from "next/link";
import { ArrowRight, Clock, Hotel, MapPin, Plane } from "lucide-react";
import { LOCATIONS } from "@/lib/catalogue";

export const metadata = { title: "Pickup locations in Kota Kinabalu" };

export default function PickupLocationsPage() {
  return (
    <div className="mx-auto max-w-4xl bg-white px-5 py-12 text-[#102e26] sm:px-8 sm:py-20">
      <p className="mb-3 text-xs font-extrabold uppercase tracking-[0.16em]">Kota Kinabalu, Sabah</p>
      <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">Pickup locations</h1>
      <p className="mt-4 max-w-xl text-lg leading-relaxed text-[#4b6259]">
        Choose a starting point to see cars for your trip. Locations and hours are examples, shown in Malaysia time.
      </p>

      <ul className="mt-9 grid gap-4 sm:grid-cols-2">
        {LOCATIONS.map(({ id, name, type, operatingHours }) => {
          const Icon = type === "airport" ? Plane : type === "hotel" ? Hotel : MapPin;
          return (
            <li key={id}>
              <Link
                href={`/vehicles?pickup=${id}`}
                className="group flex h-full flex-col items-start rounded-3xl bg-[#f4f6f4] p-6 transition-colors hover:bg-[#edf1ec] sm:p-7"
              >
                <Icon aria-hidden="true" size={26} strokeWidth={1.7} />
                <h2 className="mb-4 mt-5 text-xl font-bold leading-snug tracking-tight">{name}</h2>
                <span className="mt-auto flex items-center gap-2 text-sm font-medium text-[#4b6259]">
                  <Clock aria-hidden="true" size={15} /> {operatingHours}
                </span>
                <span className="mt-6 inline-flex items-center gap-3 rounded-full bg-[#d3fa62] px-5 py-3 text-sm font-bold group-hover:bg-[#c5ef50]">
                  Find cars <ArrowRight aria-hidden="true" size={16} />
                </span>
              </Link>
            </li>
          );
        })}
      </ul>

      <p className="mt-6 text-sm leading-relaxed text-[#4b6259]">
        Our team will confirm the exact meeting point and time with you before pickup.
      </p>
    </div>
  );
}
