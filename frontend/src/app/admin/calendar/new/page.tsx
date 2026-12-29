import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { StaffHeader } from "@/app/admin/bookings/staff-header";
import { defaultTrip, malaysiaToday, withDuration } from "@/lib/rental";
import { database } from "@/lib/server/database";
import { SettingsProvider } from "@/components/site-settings";
import { publicSettings } from "@/lib/server/locations";
import { listFleet } from "@/lib/server/fleet";
import { requireStaff } from "@/lib/server/staff";
import { BookingForm } from "./booking-form";

export const metadata = { title: "Add booking", robots: { index: false, follow: false } };

type Query = { vehicleId?: string | string[]; date?: string | string[]; check?: string | string[] };

export default async function NewBookingPage({ searchParams }: { searchParams: Promise<Query> }) {
  const actor = await requireStaff();
  const { vehicleId, date, check } = await searchParams;
  const checking = check === "1" && vehicleId === undefined;
  const [fleet, settings] = await Promise.all([
    database().then(db => listFleet(db, true)).catch(() => null),
    publicSettings().catch(() => null),
  ]);
  const requestedId = typeof vehicleId === "string" && vehicleId.length <= 32 ? vehicleId : "";
  const car = fleet?.find(item => item.id === requestedId);
  const now = new Date();
  const today = malaysiaToday(now);
  const supported = car && settings?.locations.filter(point => car.pickupLocations.includes(point.id));
  const trip = defaultTrip(now, supported?.length ? supported : settings?.locations);

  // A calendar selection refers to the date in Sabah, regardless of staff device settings.
  if (date !== undefined) {
    trip.pickupDate = typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : "";
  }
  if (trip.pickupDate === today) {
    const nextSlot = new Date(Math.ceil((now.getTime() + 1) / 1_800_000) * 1_800_000 + 8 * 3_600_000);
    const localTime = nextSlot.toISOString().slice(11, 16);
    if (localTime > trip.pickupTime) trip.pickupTime = localTime;
  }

  return (
    <div className="staff-workspace">
      <StaffHeader active="calendar" />
      <main className="mx-auto max-w-6xl px-4 pt-6 pb-12 sm:px-8 sm:pt-9">
        <Link href="/admin/calendar" className="inline-flex min-h-10 items-center gap-2 text-sm font-bold hover:underline">
          <ArrowLeft size={16} aria-hidden="true" /> Back to calendar
        </Link>
        <h1 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">{checking ? "Check availability" : "Add booking"}</h1>
        <p className="mt-2 mb-7 text-sm leading-relaxed text-[#52695f]">
          {checking ? "Enter the trip details, then select an available car to continue to booking." :
            "Record a rental you’ve already agreed with the customer."} All times are local to Sabah.
        </p>
        {!fleet || !settings?.locations.length ? <p role="alert" className="field-error">Couldn’t load the fleet or locations. Refresh this page to try again.</p> :
          !fleet.length ? <div className="rounded-2xl border border-[#dce5df] bg-white p-6">
            <p>No cars are currently listed. Add a car or make an existing car available first.</p>
            <Link href="/admin/vehicles" className="action dark mt-4">Manage fleet</Link>
          </div> :
          <SettingsProvider settings={settings}>
            <BookingForm canReduce={actor.id === "superadmin" && actor.role === "admin"}
              key={trip.pickupDate + ":" + requestedId + ":" + checking} initial={withDuration(trip, 1)} checking={checking}
              now={now.getTime()} fleet={car ? [car, ...fleet.filter(item => item.id !== car.id)] : fleet}
              preselected={car?.id ?? ""} missingCar={vehicleId !== undefined && !car} />
          </SettingsProvider>}
      </main>
    </div>
  );
}
