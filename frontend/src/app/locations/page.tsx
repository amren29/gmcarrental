import Link from "next/link";
import { connection } from "next/server";
import { ArrowRight, Clock, Hotel, MapPin, Plane } from "lucide-react";
import { CustomerService } from "@/components/layout/customer-service";
import { publicSettings } from "@/lib/server/locations";
import { formatCurrency } from "@/lib/utils";

export const metadata = { title: "Pickup locations in Sandakan" };

export default async function PickupLocationsPage() {
  await connection();
  const settings = await publicSettings().catch(() => null);
  return (
    <div className="mx-auto max-w-4xl bg-white px-5 py-12 text-[#102e26] sm:px-8 sm:py-20">
      <p className="mb-3 text-xs font-extrabold uppercase tracking-[0.16em]">Sandakan, Sabah</p>
      <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">Pickup locations</h1>
      {!settings ? (
        <p className="mt-6" role="alert">We couldn’t load the locations. Please refresh the page in a moment.</p>
      ) : (
        <>
          <p className="mt-4 max-w-2xl text-lg leading-relaxed text-[#4b6259]">
            Choose a pickup point to find cars. You can select a different return point when you search.
            All times are local to Sabah.
          </p>
          <ul className="mt-9 grid gap-4 sm:grid-cols-2">
            {settings.locations.map(({ id, name, type, address, operatingHours, pickupFee = 0, returnFee = 0 }) => {
              const Icon = type === "airport" ? Plane : type === "hotel" ? Hotel : MapPin;
              return (
                <li key={id} className="min-w-0">
                  <Link
                    href={`/vehicles?pickup=${encodeURIComponent(id)}`}
                    className="flex h-full flex-col items-start rounded-3xl bg-[#f4f6f4] p-6 transition-colors hover:bg-[#edf1ec] sm:p-7"
                  >
                    <Icon aria-hidden="true" size={26} strokeWidth={1.7} />
                    <h2 className="mt-5 text-xl font-bold leading-snug tracking-tight [overflow-wrap:anywhere]">{name}</h2>
                    {address && address !== name &&
                      <span className="mt-1 text-sm leading-relaxed text-[#4b6259] [overflow-wrap:anywhere]">{address}</span>}
                    <span className="mt-auto flex items-center gap-2 pt-5 text-sm text-[#4b6259]">
                      <Clock aria-hidden="true" size={15} /> {operatingHours}
                    </span>
                    <span className="mt-2 text-sm font-semibold">
                      {pickupFee || returnFee
                        ? `Pickup ${formatCurrency(pickupFee)} · Return ${formatCurrency(returnFee)}`
                        : "No pickup or return fee"}
                    </span>
                    <span className="mt-6 inline-flex items-center gap-3 rounded-full bg-[#d3fa62] px-5 py-3 text-sm font-bold">
                      Find cars <ArrowRight aria-hidden="true" size={16} />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
          <p className="mt-6 text-sm leading-relaxed text-[#4b6259]">
            We add the pickup fee at your starting point and the return fee at your final stop to your estimate.
            Trips outside Sandakan cost an extra RM50 per rental day, with a minimum of two rental days.{" "}
            <Link href="/terms" className="font-bold underline underline-offset-4">Read the rental terms</Link>.
          </p>
          <CustomerService contacts={settings} />
        </>
      )}
    </div>
  );
}
