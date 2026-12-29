import Link from "next/link";
import { connection } from "next/server";
import { ArrowUpRight, CalendarCheck, CircleHelp, MapPin, Plane } from "lucide-react";
import { ContactLinks } from "@/components/layout/customer-service";
import { publicSettings } from "@/lib/server/locations";
import { EnquiryForm } from "./enquiry-form";

export const metadata = { title: "Contact us" };

const help = [
  { href: "/request-status", label: "Track a request", icon: CalendarCheck },
  { href: "/locations", label: "Pickup locations", icon: MapPin },
  { href: "/faq", label: "Frequently asked questions", icon: CircleHelp },
];

export default async function ContactPage() {
  await connection();
  const settings = await publicSettings().catch(() => null);
  return (
    <section id="support" aria-labelledby="contact-heading"
      className="mx-auto grid w-[88%] max-w-[1080px] items-start gap-y-8 py-9 sm:py-14 lg:grid-cols-[.85fr_1.15fr] lg:gap-x-[7%] lg:py-16">
      <div className="min-w-0">
        <p className="flex items-center gap-2 text-xs font-extrabold tracking-[.14em] uppercase text-[#37634e]">
          <span className="grid size-9 place-items-center rounded-full bg-[var(--lime)]">
            <Plane size={18} aria-hidden="true" />
          </span>
          Sandakan, Sabah
        </p>
        <h1 id="contact-heading" className="mt-5 text-[clamp(2.4rem,5vw,3.65rem)] leading-[1.08] font-extrabold tracking-[-.055em]">
          Contact us
        </h1>
        <p className="mt-4 max-w-md text-base leading-relaxed text-[var(--muted)] sm:text-lg">
          Have a question about a car, airport pickup or an existing booking? Send our Sandakan team a message.
        </p>
        {settings && <ContactLinks contacts={settings} stacked />}
      </div>
      <div className="min-w-0 rounded-3xl border border-[var(--line)] bg-[var(--soft)] p-5 sm:p-8 lg:col-start-2 lg:row-span-2 lg:row-start-1">
        <EnquiryForm />
      </div>
      <nav aria-label="Rental help" className="min-w-0 divide-y divide-[var(--line)] border-y border-[var(--line)] lg:self-start">
        {help.map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} className="flex min-h-14 items-center gap-3 py-3 text-sm font-bold tracking-tight hover:underline sm:text-base">
            <Icon aria-hidden="true" className="shrink-0 text-[#386554]" size={19} />
            {label}
            <ArrowUpRight aria-hidden="true" className="ml-auto shrink-0" size={17} />
          </Link>
        ))}
      </nav>
    </section>
  );
}
