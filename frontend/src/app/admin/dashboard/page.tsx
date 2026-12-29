import Link from "next/link";
import {
  ArrowDownLeft, ArrowRight, ArrowUpRight, CalendarCheck2, CalendarDays, CalendarSync,
  CarFront, CheckCheck, ChevronRight, Clock3, Inbox, Plus, RefreshCw,
} from "lucide-react";
import { dayLabel, timeLabel } from "@/lib/format-trip";
import { formatCurrency } from "@/lib/utils";
import { requireStaff } from "@/lib/server/staff";
import { getSchedule, type ScheduleEvent } from "@/lib/server/schedule";
import { getOverview, type Overview } from "@/lib/server/overview";
import { StaffHeader } from "../bookings/staff-header";
import { Collections } from "./collections";
import "./dashboard.css";

export const metadata = { title: "Dashboard", robots: { index: false, follow: false } };

const metrics = [
  { key: "pending", label: "Pending requests", tone: "lime", Icon: Inbox },
  { key: "changes", label: "Change requests", tone: "amber", Icon: CalendarSync },
  { key: "confirmed", label: "Confirmed bookings", tone: "mint", Icon: CalendarCheck2 },
  { key: "active", label: "Rented out", tone: "forest", Icon: CarFront },
] as const;

function FleetStatus({ fleet }: { fleet: Overview["fleet"] }) {
  const sections = [
    { label: "Available", count: fleet.available, color: "#226c4b" },
    { label: "Rented out", count: fleet.rented, color: "#9ccb44" },
    { label: "Unavailable", count: fleet.unavailable, color: "#f3ac54" },
  ];
  const circumference = 2 * Math.PI * 69;
  return <section className="dash-panel dash-fleet">
    <div className="dash-title">
      <h2>Car availability</h2>
      <Link href="/admin/vehicles" aria-label="View cars"><ArrowUpRight size={19} /></Link>
    </div>
    <div className="dash-fleet-body">
      <div className="dash-ring">
        <svg viewBox="0 0 160 160" fill="none" aria-hidden="true" strokeWidth="17">
          <circle cx="80" cy="80" r="69" stroke="#edf4ef" />
          {sections.map(({ label, count, color }, i) => {
            if (!count) return null;
            const length = circumference * count / fleet.total;
            const offset = sections.slice(0, i).reduce((sum, s) => sum + s.count, 0) / fleet.total * circumference;
            const gap = count === fleet.total ? 0 : Math.min(5, length * .18);
            return <circle key={label} cx="80" cy="80" r="69" stroke={color} transform="rotate(-90 80 80)"
              strokeDasharray={[length - gap, circumference].join(" ")} strokeDashoffset={-offset - gap / 2} />;
          })}
        </svg>
        <div><strong>{fleet.total}</strong><span>Total cars</span></div>
      </div>
      <dl>
        {sections.map(s => <div key={s.label}><dt><i style={{ background: s.color }} />{s.label}</dt><dd>{s.count}</dd></div>)}
      </dl>
    </div>
  </section>;
}

function RecentBookings({ recent }: { recent: Overview["recent"] }) {
  return <section className="dash-panel dash-recent">
    <div className="dash-title"><h2>Recent bookings</h2>
      <Link href="/admin/bookings" aria-label="View all bookings">View all <ArrowRight size={15} /></Link>
    </div>
    {!recent.length ? <div className="dash-empty"><Inbox /><p>No bookings yet</p>
      <Link href="/admin/calendar/new">Create a booking</Link></div> :
      <div className="dash-rows">
        <div aria-hidden="true"><span>Customer</span><span>Car</span><span>Status</span><span>Rental</span></div>
        {recent.map(item => <Link key={item.reference} href={"/admin/bookings?reference=" + item.reference} prefetch={false}>
          <span><strong>{item.name}</strong><small>{item.reference}</small></span>
          <span>{item.vehicleName}</span>
          <span><b data-status={item.status}>{item.status === "active" ? "Rented out" : item.status}</b></span>
          <span>{formatCurrency(item.total)}</span>
        </Link>)}
      </div>}
  </section>;
}

function Handovers({ events, today }: { events: ScheduleEvent[] | null; today: string }) {
  return <section className="dash-panel">
    <div className="dash-title">
      <h2>Pickups &amp; returns</h2>
      <Link href="/admin/dashboard/schedule" aria-label="View all pickups and returns">View all <ArrowRight size={15} /></Link>
    </div>
    {events?.length ? <ul className="dash-events">
      {events.slice(0, 4).map(event => {
        const pickup = event.kind === "Pick-up";
        const Icon = event.overdue ? Clock3 : pickup ? ArrowUpRight : ArrowDownLeft;
        return <li key={event.reference + event.kind}>
          <Link href={"/admin/bookings?reference=" + event.reference} prefetch={false}>
            <i className={event.overdue ? "late" : pickup ? "out" : "in"}><Icon size={17} /></i>
            <div><strong>{event.kind} · {event.vehicle} · {event.vehicleId.toUpperCase()}</strong>
              <small>{event.overdue && <b>Overdue · </b>}{event.at.startsWith(today) ? "Today" : dayLabel(event.at.slice(0, 10)).slice(0, -5)} · {timeLabel(event.at.slice(11))}</small>
              <small>{event.location}</small>
            </div>
            <ChevronRight size={16} />
          </Link>
        </li>;
      })}
    </ul> : <div className="dash-empty"><CheckCheck /><p>{events ? "No pickups or returns in the next seven days" : "Couldn’t load pickups or returns"}</p>
      <Link href="/admin/calendar">Open calendar</Link></div>}
  </section>;
}

export default async function Dashboard() {
  const user = await requireStaff();
  const now = new Date();
  const [data, schedule] = await Promise.all([
    getOverview(now).catch(() => null), getSchedule(now).catch(() => null),
  ]);
  const events = schedule ? [...schedule.overdue, ...schedule.remaining, ...schedule.upcoming] : null;
  const date = now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kuching" });
  return <div className="staff-workspace">
    <StaffHeader active="dashboard" />
    <main className="gm-overview">
      <div className="dash-heading">
        <div><h1>Dashboard</h1><p>{date} · Sabah time</p></div>
        <div>
          <form method="get" action="/admin/dashboard">
            <button type="submit" title="Refresh dashboard" aria-label="Refresh dashboard"><RefreshCw size={17} /></button>
          </form>
          <Link href="/admin/calendar"><CalendarDays size={17} /> Booking calendar</Link>
          <Link href="/admin/calendar/new"><Plus size={18} strokeWidth={2.3} /> Add booking</Link>
        </div>
      </div>
      {!!data?.openEnquiries && (
        <Link href="/admin/enquiries" prefetch={false}
          className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#cee1ac] bg-[#f3fade] px-5 py-4 text-sm font-extrabold hover:bg-[#eaf7c0]">
          <Inbox size={19} aria-hidden="true" />
          {data.openEnquiries} open {data.openEnquiries === 1 ? "message" : "messages"}
          <span className="ml-auto inline-flex items-center gap-1">View inbox <ArrowRight size={16} aria-hidden="true" /></span>
        </Link>
      )}
      {data && user.role === "admin" && !data.hasContacts && (
        <aside className="flex flex-wrap items-center justify-between gap-x-5 gap-y-1 rounded-2xl border border-[#dce5df] bg-white px-5 py-3 text-sm">
          <p>Customers can use the contact form. Add phone, WhatsApp or email for direct replies.</p>
          <Link className="inline-flex min-h-10 items-center gap-1 font-bold text-[#155239] underline underline-offset-4"
            href="/admin/locations#customer-service">
            Set up customer contacts <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </aside>
      )}
      {data ? <>
        <div className="dash-metrics">
          {metrics.map(({ key, label, tone, Icon }) => <Link key={key} href={"/admin/bookings?status=" + key}
            className={tone} prefetch={false}>
            <div><span>{label}</span><strong>{data[key]}</strong></div>
            <i><Icon size={26} strokeWidth={1.9} /></i>
          </Link>)}
        </div>
        <div className="dash-grid">
          <Collections days={data.collections} />
          <FleetStatus fleet={data.fleet} />
          <RecentBookings recent={data.recent} />
          <Handovers events={events} today={data.today} />
        </div>
      </> : <p role="alert" className="dash-panel">Couldn’t load the dashboard. Try refreshing or <Link className="underline" href="/admin/bookings">open bookings</Link>.</p>}
    </main>
  </div>;
}
