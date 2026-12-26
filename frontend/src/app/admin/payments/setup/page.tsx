import Link from "next/link";
import { ArrowLeft, RefreshCw } from "lucide-react";
import { StaffHeader } from "@/app/admin/bookings/staff-header";
import { database } from "@/lib/server/database";
import { readPaymentSettings, editorSettings } from "@/lib/server/payment-settings";
import { requireStaff } from "@/lib/server/staff";
import { SettingsForm } from "./settings-form";

export const metadata = { title: "Payment setup", robots: { index: false, follow: false } };

export default async function PaymentSetupPage() {
  await requireStaff();
  const settings = await database().then(readPaymentSettings).then(editorSettings).catch(() => null);
  return (
    <div className="min-h-dvh bg-[#f4f7f5] text-[#102e26]">
      <StaffHeader active="payments" />
      <main className="mx-auto max-w-5xl px-4 pt-5 pb-12 sm:px-8 sm:pt-8">
        <Link href="/admin/payments" className="inline-flex min-h-11 items-center gap-2 text-sm font-bold hover:underline">
          <ArrowLeft size={16} aria-hidden="true" /> All payments
        </Link>
        <h1 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">Payment setup</h1>
        <p className="mt-2 mb-7 max-w-2xl text-sm leading-relaxed text-[#52695f]">
          Saved bank details appear in your WhatsApp payment requests. The payment request PDF also includes your merchant QR if you upload one.
        </p>
        {settings ? <SettingsForm key={settings.revision} initial={settings} /> :
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950" role="alert">
            <p>Couldn’t load the current payment details. Refresh before making changes.</p>
            <form method="get" action="/admin/payments/setup">
              <button className="mt-3 inline-flex min-h-11 items-center gap-2 font-bold underline"><RefreshCw size={16} /> Refresh details</button>
            </form>
          </div>}
      </main>
    </div>
  );
}
