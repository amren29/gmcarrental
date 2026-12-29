import Link from "next/link";
import { ArrowRight, Mail, MessageCircle, Phone } from "lucide-react";
import type { SiteSettings } from "@/lib/site-settings";
import { whatsAppNumber } from "@/lib/whatsapp";

type Contacts = Pick<SiteSettings, "phone" | "whatsapp" | "email">;

export function ContactLinks({ contacts, stacked }: { contacts: Contacts; stacked?: boolean }) {
  const { phone, whatsapp, email } = contacts;
  const chat = whatsAppNumber(whatsapp);
  const dial = phone.replace(/[ ()-]/g, "");
  const channels = [
    { name: "WhatsApp", value: whatsapp, href: chat ? `https://wa.me/${chat}` : "", icon: MessageCircle },
    { name: "Call", value: phone, href: /^\+?[1-9]\d{7,14}$/.test(dial) ? "tel:" + dial : "", icon: Phone },
    { name: "Email", value: email, href: /^[^\s@]+@[^\s@]+\.\S+$/.test(email) ? "mailto:" + encodeURIComponent(email).replace("%40", "@") : "", icon: Mail },
  ].filter(channel => channel.href);

  if (!channels.length) return null;
  return (
    <div className={stacked ? "mt-6 grid gap-2" : "mt-6 flex flex-wrap gap-3"}>
      {channels.map(({ href, name, value, icon: Icon }) => (
        <a key={name} href={href}
          className="flex min-w-0 max-w-full grow items-center gap-3 rounded-2xl border border-[var(--line)] bg-white px-4 py-3 text-sm hover:bg-[#eefad8]">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[var(--lime)]">
            <Icon aria-hidden="true" size={19} />
          </span>
          <span className="min-w-0 wrap-anywhere">
            <strong className="block font-extrabold">{name}</strong>{value}
          </span>
        </a>
      ))}
    </div>
  );
}

export function CustomerService({ contacts }: { contacts: Contacts }) {
  return (
    <section id="support" aria-labelledby="support-title" className="mt-12 scroll-mt-8 rounded-3xl bg-[#f4f6f4] px-6 py-8 sm:p-10">
      <h2 id="support-title" className="text-3xl font-extrabold tracking-tight">Customer service</h2>
      <p className="mt-3 max-w-2xl leading-relaxed text-[#4b6259]">
        Ask our Sandakan team about a car, a pickup point or an existing booking.
      </p>
      <ContactLinks contacts={contacts} />
      <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
        <Link href="/contact" className="action dark">Contact us <ArrowRight size={17} aria-hidden="true" /></Link>
        <Link href="/request-status" className="text-link">Check request status <ArrowRight size={17} aria-hidden="true" /></Link>
      </div>
    </section>
  );
}
