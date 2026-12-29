import Link from "next/link";
import { ArrowLeft, ArrowRight, Inbox, Mail, MessageCircle, Phone, RefreshCw } from "lucide-react";
import { StaffHeader } from "@/app/admin/bookings/staff-header";
import { validBookingPhone } from "@/lib/booking-phone";
import { database } from "@/lib/server/database";
import { listEnquiries, type Enquiry, type EnquiryStatus } from "@/lib/server/enquiries";
import { alertSetupHint, getAlertSettings } from "@/lib/server/enquiry-alerts";
import { requireStaff } from "@/lib/server/staff";
import { whatsAppNumber } from "@/lib/whatsapp";
import { AlertSettings } from "./alert-settings";
import { EnquiryActions } from "./enquiry-actions";

export const metadata = { title: "Messages", robots: { index: false, follow: false } };

const time = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kuching", dateStyle: "medium", timeStyle: "short",
});
const link = "inline-flex min-h-10 items-center gap-1.5 font-bold text-[#176146] hover:underline underline-offset-4";

function inboxLink(status: EnquiryStatus, page = 1) {
  const query = new URLSearchParams();
  if (status === "resolved") query.set("status", status);
  if (page > 1) query.set("page", String(page));
  return "/admin/enquiries" + (query.size ? "?" + query : "");
}

const alerts = {
  pending: "WhatsApp pending",
  accepted: "WhatsApp accepted",
  failed: "WhatsApp failed",
  uncertain: "WhatsApp unconfirmed",
  skipped: "WhatsApp skipped",
} as const;

function EnquiryRow({ item, open, canDelete, admin }: {
  item: Enquiry; open: boolean; canDelete: boolean; admin: boolean;
}) {
  const { reference, name, contact, createdAt, message } = item;
  const chat = whatsAppNumber(contact);
  const phone = validBookingPhone(contact) ? contact.replace(/[ ()-]/g, "") : null;
  const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact) ? encodeURIComponent(contact).replace("%40", "@") : null;

  return (
    <article aria-labelledby={reference} className="grid min-w-0 items-start gap-3 px-5 py-5 text-sm lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto] lg:gap-6 lg:px-6">
      <div className="min-w-0 wrap-anywhere">
        <h2 id={reference} className="text-base font-extrabold">{name}</h2>
        <p className="mt-0.5 text-[#52695f]">{contact}</p>
        <div className="mt-1 flex flex-wrap gap-x-4">
          {chat && <a className={link} href={"https://wa.me/" + chat} target="_blank" rel="noopener noreferrer">
            <MessageCircle size={16} aria-hidden="true" /> WhatsApp
          </a>}
          {phone && <a className={link} href={"tel:" + phone}><Phone size={15} aria-hidden="true" /> Call</a>}
          {email && <a className={link} href={"mailto:" + email}><Mail size={16} aria-hidden="true" /> Email</a>}
        </div>
      </div>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-[#52695f]">
          <span className="font-mono">{reference}</span>
          <time dateTime={createdAt}>{time.format(new Date(createdAt))}</time>
          {admin && item.alertStatus && (
            <span className={item.alertStatus === "accepted" ? "text-[#176146]" : "text-amber-900"}
              title={item.alertStatus === "accepted" ? "WhatsApp accepted the alert. Delivery is unverified." : undefined}>
              {alerts[item.alertStatus]}
            </span>
          )}
        </div>
        <p className="mt-2 leading-relaxed whitespace-pre-wrap wrap-anywhere">{message}</p>
      </div>
      <EnquiryActions reference={reference} open={open} canDelete={canDelete} />
    </article>
  );
}

export default async function EnquiriesPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const staff = await requireStaff();
  const canDelete = staff.id === "superadmin" && staff.role === "admin";
  const query = await searchParams;
  const status = query.status === "resolved" ? "resolved" : "open";
  const page = typeof query.page === "string" && /^[1-9]\d{0,5}$/.test(query.page) ? Number(query.page) : 1;
  const admin = staff.role === "admin";
  const db = await database().catch(() => null);
  const [data, settings] = await Promise.all([
    db ? listEnquiries(db, status, page).catch(() => null) : null,
    db && admin ? getAlertSettings(db).catch(() => null) : null,
  ]);
  const open = status === "open";

  return (
    <div className="staff-workspace">
      <StaffHeader active="enquiries" />
      <main>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1>Messages</h1>
          <form method="get" action="/admin/enquiries">
            {!open && <input type="hidden" name="status" value="resolved" />}
            {page > 1 && <input type="hidden" name="page" value={page} />}
            <button className="flex min-h-11 items-center gap-2 text-sm font-semibold hover:underline">
              <RefreshCw size={15} aria-hidden="true" /> Refresh
            </button>
          </form>
        </div>
        <p className="mt-1 text-sm text-[#52695f]">
          Messages from Contact Us appear here. Reply to the customer, then mark the message as resolved. Times are local to Sabah.
        </p>
        {admin && (settings ? (
          <AlertSettings {...settings} setupHint={settings.ready ? "" : alertSetupHint()} />
        ) : (
          <p role="alert" className="mt-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-950">
            Couldn’t load WhatsApp alert settings. Refresh to try again.
          </p>
        ))}
        <div className="staff-list-tools">
          <nav aria-label="Message status">
            <Link href={inboxLink("open")} prefetch={false} aria-label="Open" aria-current={open ? "page" : undefined}>
              Open{data && <span className="ml-2 text-xs">{data.openCount}</span>}
            </Link>
            <Link href={inboxLink("resolved")} prefetch={false} aria-current={!open ? "page" : undefined}>Resolved</Link>
          </nav>
          {data && <p role="status" className="text-sm text-[#52695f]">
            {data.total} {status} {data.total === 1 ? "message" : "messages"}
          </p>}
        </div>
        {!data ? (
          <p role="alert" className="rounded-xl bg-amber-50 p-5 text-sm text-amber-950">Couldn’t load messages. Please refresh the list.</p>
        ) : !data.items.length ? (
          <div className="rounded-2xl border border-[#dce5df] bg-white px-5 py-12 text-center">
            <Inbox className="mx-auto text-[#52695f]" size={30} aria-hidden="true" />
            <h2 className="mt-3 text-lg font-extrabold">{open ? "No open messages" : "No resolved messages"}</h2>
          </div>
        ) : (
          <div className="divide-y divide-[#dce5df] rounded-2xl border border-[#dce5df] bg-white">
            {data.items.map(item => <EnquiryRow key={item.reference} item={item} open={open} canDelete={canDelete} admin={admin} />)}
          </div>
        )}
        {data && data.pages > 1 && (
          <nav aria-label="Message pages" className="mt-4 flex flex-wrap items-center justify-end gap-4 text-sm">
            {data.page > 1 && <Link className={link} prefetch={false} href={inboxLink(status, data.page - 1)}>
              <ArrowLeft size={16} aria-hidden="true" /> Previous
            </Link>}
            <span>Page {data.page} of {data.pages}</span>
            {data.page < data.pages && <Link className={link} prefetch={false} href={inboxLink(status, data.page + 1)}>
              Next <ArrowRight size={16} aria-hidden="true" />
            </Link>}
          </nav>
        )}
      </main>
    </div>
  );
}
