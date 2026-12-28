import Link from "next/link";
import { ArrowRight, RefreshCw } from "lucide-react";
import { dayLabel } from "@/lib/format-trip";
import { getSchedule, type ScheduleEvent } from "@/lib/server/schedule";
import { requireStaff } from "@/lib/server/staff";
import { StaffHeader } from "../../bookings/staff-header";

export const metadata = {
  title: "Rental schedule",
  robots: { index: false, follow: false },
};

function EventList({ title, events, empty }: { title: string; events: ScheduleEvent[]; empty: string }) {
  return (
    <section className="mt-8">
      <h2 className="mb-3 text-xl font-bold tracking-tight">{title} · {events.length}</h2>
      {!events.length ? (
        <p className="rounded-2xl border border-[#e4eaf2] bg-white p-5 text-sm text-[#60708a]">{empty}</p>
      ) : (
        <ul className="divide-y divide-[#e4eaf2] overflow-hidden rounded-2xl border border-[#e4eaf2] bg-white">
          {events.map(event => (
            <li key={event.reference + event.kind}>
              <Link
                href={`/admin/bookings?reference=${event.reference}`}
                className="grid gap-3 p-5 text-sm hover:bg-[#f5f7fc] focus-visible:outline-offset-[-4px] md:grid-cols-[1.2fr_1fr_1fr_1fr] md:items-center md:gap-6"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-3 py-1 text-xs font-bold ${event.overdue
                    ? "bg-red-100 text-red-900" : event.kind === "Pick-up" ? "bg-[#e3eaff] text-[#354ccd]" : "bg-sky-100 text-sky-900"}`}>
                    {event.kind}
                  </span>
                  <time className="font-semibold tabular-nums" dateTime={event.at + ":00+08:00"}>
                    {dayLabel(event.at.slice(0, 10))} · {event.at.slice(11)}
                  </time>
                </div>
                <div className="[overflow-wrap:anywhere]">
                  <p className="font-bold">{event.vehicle}</p>
                  <p className="mt-1 text-[#60708a]">{event.name}</p>
                </div>
                <p>{event.location}</p>
                <div className="flex items-center justify-between gap-2 font-mono font-semibold md:justify-end">
                  <span>{event.reference}</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default async function AdminDashboardPage() {
  await requireStaff();
  const schedule = await getSchedule().catch(() => null);
  return (
    <div className="staff-workspace">
      <StaffHeader active="schedule" />
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-8 sm:py-12">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Rental schedule</h1>
          <form action="/admin/dashboard/schedule" method="get">
            <button className="flex min-h-11 items-center gap-2 text-sm font-semibold hover:underline">
              <RefreshCw size={15} aria-hidden="true" /> Refresh
            </button>
          </form>
        </div>
        {!schedule ? (
          <p role="alert" className="mt-5 rounded-xl bg-red-50 p-4 text-red-900">Couldn’t load the schedule. Please refresh.</p>
        ) : (
          <>
            <p className="mt-2 text-sm text-[#60708a]">{dayLabel(schedule.today)} · Sabah time. Open a booking to record the handover.</p>
            <Link href="/admin/bookings?status=pending" className="mt-6 flex items-center justify-between gap-4 rounded-2xl bg-[#26355b] p-5 text-white hover:bg-[#244b40]">
              <span className="font-semibold">
                <span className="mr-2 text-xl font-bold text-[#aabfff]">{schedule.pending}</span>
                {schedule.pending === 1 ? "request awaiting review" : "requests awaiting review"}
              </span>
              <ArrowRight size={18} aria-hidden="true" />
            </Link>
            {schedule.overdue.length > 0 && <EventList title="Overdue" events={schedule.overdue} empty="" />}
            <EventList title="Later today" events={schedule.remaining} empty="No more pick-ups or returns scheduled today." />
            <EventList title="Next seven days" events={schedule.upcoming} empty="No pick-ups or returns scheduled for the next seven days." />
          </>
        )}
      </main>
    </div>
  );
}
