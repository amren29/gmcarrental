import Link from "next/link";
import { CalendarSearch, Plus, RefreshCw } from "lucide-react";
import { malaysiaToday } from "@/lib/rental";
import { getCalendar } from "@/lib/server/calendar";
import { requireStaff } from "@/lib/server/staff";
import { StaffHeader } from "../bookings/staff-header";
import { CalendarGrid } from "./calendar-grid";
import { calendarPeriod } from "./period";
import { PeriodControls } from "./period-controls";

export const metadata = { title: "Booking calendar", robots: { index: false, follow: false } };

type Params = Promise<{ date?: string | string[]; view?: string | string[]; vehicleId?: string | string[] }>;

export default async function CalendarPage({ searchParams }: { searchParams: Params }) {
  await requireStaff();
  const { date, view, vehicleId } = await searchParams;
  const today = malaysiaToday();
  const period = calendarPeriod(date, view, today);
  const calendar = await getCalendar(period.dates[0], period.until).catch(() => null);

  return (
    <div className="min-h-dvh bg-[#f4f7f5] text-[#102e26]">
      <StaffHeader active="calendar" />
      <main className="mx-auto max-w-7xl px-3 py-7 sm:px-8 sm:py-10">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Booking calendar</h1>
            <p className="mt-2 text-sm text-[#52695f]">Choose a free day to start a booking, or open an occupied day for times and details.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm font-bold">
            <Link href="/admin/calendar/new?check=1" className="flex min-h-12 items-center gap-2 rounded-xl border border-[#becdc6] bg-white px-3 hover:border-[#102e26] sm:px-5">
              <CalendarSearch size={18} aria-hidden="true" /> Check availability
            </Link>
            <Link href="/admin/calendar/new" className="flex min-h-12 items-center gap-2 rounded-xl bg-[#d3fa62] px-3 hover:bg-[#c4ed48] sm:px-5">
              <Plus size={18} aria-hidden="true" /> Add booking
            </Link>
          </div>
        </div>
        <section className="overflow-hidden rounded-2xl border border-[#dce5df] bg-white">
          <div className="p-4 sm:p-6"><PeriodControls period={period} today={today} /></div>
          {calendar ? <CalendarGrid period={period} cars={calendar.cars} events={calendar.events} now={calendar.now}
            vehicleId={typeof vehicleId === "string" ? vehicleId : undefined} /> :
            <div role="alert" className="mx-4 mb-5 rounded-xl bg-amber-50 p-5 text-sm text-amber-950 sm:mx-6">
              <p className="font-bold">We couldn’t load the calendar.</p>
              <p className="mt-1">Please refresh before checking availability.</p>
              <form action="/admin/calendar" method="get">
                <input type="hidden" name="date" value={period.date} />
                <input type="hidden" name="view" value={period.view} />
                <button className="mt-3 flex min-h-11 items-center gap-2 rounded-xl border border-amber-800 px-4 font-bold">
                  <RefreshCw size={16} /> Try again
                </button>
              </form>
            </div>}
        </section>
      </main>
    </div>
  );
}
