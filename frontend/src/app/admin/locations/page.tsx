import Link from "next/link";
import { StaffHeader } from "@/app/admin/bookings/staff-header";
import { database } from "@/lib/server/database";
import { getSettings } from "@/lib/server/locations";
import { requireAdmin } from "@/lib/server/staff";
import { SettingsEditor } from "./settings-editor";

export const metadata = { title: "Locations and contacts", robots: { index: false, follow: false } };

export default async function LocationsPage() {
  await requireAdmin();
  const settings = await database().then(getSettings).catch(() => null);
  return (
    <div className="staff-workspace">
      <StaffHeader active="locations" />
      <main className="mx-auto max-w-6xl px-4 py-7 sm:px-8 sm:py-10">
        <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Locations and contacts</h1>
        <p className="mt-2 mb-7 max-w-2xl text-sm leading-relaxed text-[#52695f]">
          Set the fee for stops outside the airport zone or choose a fee for each location. Existing bookings keep their original fees.
          Choose which cars are available at each new location under <Link href="/admin/vehicles" className="font-bold underline">Cars</Link>.
        </p>
        {settings ? <SettingsEditor settings={settings} /> : (
          <p className="rounded-xl bg-amber-50 p-5 text-sm text-amber-950" role="alert">
            Couldn’t load these settings. Refresh before making changes.
          </p>
        )}
      </main>
    </div>
  );
}
