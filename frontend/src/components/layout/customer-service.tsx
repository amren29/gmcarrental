import Link from "next/link";
import { ArrowRight, Mail, MessageCircle, Phone } from "lucide-react";
import type { SiteSettings } from "@/lib/site-settings";
import { whatsAppNumber } from "@/lib/whatsapp";

type Contacts = Pick<SiteSettings, "phone" | "whatsapp" | "email">;

export function CustomerService({ contacts }: { contacts: Contacts }) {
  const { phone, whatsapp, email } = contacts;
  const chat = whatsAppNumber(whatsapp);
  const dial = phone.replace(/[ ()-]/g, "");
  const channels = [
    { name: "WhatsApp", value: whatsapp, href: chat ? `https://wa.me/${chat}` : "", icon: MessageCircle },
    { name: "Call", value: phone, href: /^\+?[1-9]\d{7,14}$/.test(dial) ? "tel:" + dial : "", icon: Phone },
    { name: "Email", value: email, href: /^[^\s@]+@[^\s@]+\.\S+$/.test(email) ? "mailto:" + encodeURIComponent(email).replace("%40", "@") : "", icon: Mail },
  ].filter(channel => channel.href);

  return (
    <section id="support" aria-labelledby="support-title" className="mt-12 scroll-mt-8 rounded-3xl bg-[#f4f6f4] px-6 py-8 sm:p-10">
      <h2 id="support-title" className="text-3xl font-extrabold tracking-tight">Customer service</h2>
      <p className="mt-3 max-w-2xl leading-relaxed text-[#4b6259]">
        {channels.length
          ? "Ask our Sandakan team about pickup, a payment or a change to your trip. If you’ve already booked, have your reference ready."
          : "Send a rental request and our Sandakan team will contact you by phone, WhatsApp or email. If you’ve already booked, reply to your confirmation message for help."}
      </p>
      {channels.length > 0 && (
        <div className="mt-6 flex flex-wrap gap-3">
          {channels.map(({ href, name, value, icon: Icon }) => (
            <a key={name} href={href} className="flex min-w-0 max-w-full grow items-center gap-3 rounded-2xl bg-white p-4 text-sm hover:bg-[#e9f9ba]">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#d3fa62]">
                <Icon aria-hidden="true" size={19} />
              </span>
              <span className="min-w-0 [overflow-wrap:anywhere]">
                <strong className="block font-extrabold">{name}</strong>{value}
              </span>
            </a>
          ))}
        </div>
      )}
      <Link href="/request-status" className="text-link mt-6">Check request status <ArrowRight size={17} aria-hidden="true" /></Link>
    </section>
  );
}
