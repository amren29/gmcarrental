import { publicSettings } from "@/lib/server/locations";
import { SettingsProvider } from "@/components/site-settings";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { StaffHeader } from "@/app/admin/bookings/staff-header";
import { database } from "@/lib/server/database";
import { getCar } from "@/lib/server/fleet";
import { requireStaff } from "@/lib/server/staff";
import { CarEditor } from "./car-editor";

export const metadata = { title: "Manage car", robots: { index: false, follow: false } };

export default async function EditCarPage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  const settings = await publicSettings();
  const { id } = await params;
  const adding = id === "new";
  const car = adding ? undefined : await database().then(db => getCar(db, id)).catch(() => undefined);
  if (car === null) notFound();
  const year = new Date(new Date().getTime() + 8 * 3600000).getUTCFullYear();

  return (
    <SettingsProvider settings={settings}>
      <div className="min-h-dvh bg-[#f4f7f5] text-[#102e26]">
        <StaffHeader active="fleet" />
        <main className="mx-auto max-w-6xl px-4 pt-6 pb-12 sm:px-8 sm:pt-9">
          <Link href="/admin/vehicles" className="inline-flex min-h-10 items-center gap-2 text-sm font-bold hover:underline">
            <ArrowLeft size={16} /> Back to fleet
          </Link>
          <h1 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">{adding ? "Add car" : "Edit car"}</h1>
          <p className="mt-2 mb-7 text-sm text-[#52695f]">
            {adding ? "Each listing represents one car with its own rental calendar." : "Changes apply to new searches. Existing rental requests keep their original estimates."}
          </p>
          {!adding && !car ? <p role="alert">Couldn’t load this car. Refresh the page to try again.</p> :
            <CarEditor key={id} car={car} year={year} />}
        </main>
      </div>
    </SettingsProvider>
  );
}
