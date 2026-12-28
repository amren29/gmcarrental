import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { CheckCircle2, CircleAlert, RefreshCw, ShieldCheck } from "lucide-react";
import { StaffHeader } from "@/app/admin/bookings/staff-header";
import { readCleanup } from "@/lib/server/cleanup";
import { database } from "@/lib/server/database";
import { requireStaff, sessionCookie } from "@/lib/server/staff";
import { CleanupForm } from "./cleanup-form";

export const metadata = { title: "Bulk delete", robots: { index: false, follow: false } };

const notices = new Map([
  ["deleted", "Selected records deleted. The list below shows what remains."],
  ["stale", "Records changed while you were reviewing them. Nothing was deleted. Check the updated list."],
  ["invalid", "Nothing was deleted. Select records and type DELETE on the review screen."],
  ["linked", "Nothing was deleted. A selected car still has bookings or service blocks."],
  ["sending", "Nothing was deleted. A WhatsApp send is in progress. Refresh in two minutes."],
  ["offline", "Couldn’t verify the result. Refresh and check what remains before trying again."],
]);

export default async function CleanupPage({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const actor = await requireStaff();
  if (actor.id !== "superadmin" || actor.role !== "admin") redirect("/admin/bookings");
  const token = (await cookies()).get(sessionCookie)?.value ?? "";
  const data = await database().then(db => readCleanup(db, token)).catch(() => undefined);
  if (data === null) redirect("/admin/login");
  const { notice } = await searchParams;
  const message = data && notices.get(notice ?? "");
  const success = notice === "deleted";

  return (
    <div className="staff-workspace">
      <StaffHeader active="bookings" />
      <main className="mx-auto max-w-6xl px-4 py-7 sm:px-8 sm:py-10">
        <Link href="/admin/bookings" className="mb-3 inline-block text-sm font-bold underline">Back to rental requests</Link>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Bulk delete</h1>
          <span className="flex items-center gap-2 text-sm font-bold text-[#446458]">
            <ShieldCheck size={18} aria-hidden="true" /> Super Admin only
          </span>
        </div>
        <p className="mt-3 mb-6 max-w-3xl text-sm leading-6 text-[#52695f] sm:text-base">
          Test and real records appear together. Select only the records you want to remove.
          Your Super Admin account, bank details and payment QR will stay in place.
        </p>
        {message && <p role={success ? "status" : "alert"}
          className={"mb-5 flex items-center gap-3 rounded-xl p-4 text-sm font-bold " +
            (success ? "bg-emerald-100 text-emerald-950" : "bg-amber-100 text-amber-950")}>
          {success ? <CheckCircle2 size={19} /> : <CircleAlert size={19} />} {message}
        </p>}
        {!data ? (
          <div role="alert" className="rounded-xl bg-amber-50 p-5 text-amber-950">
            Couldn’t load the list. Check your connection and try again.
            <a href="/admin/cleanup" className="mt-3 flex items-center gap-2 font-bold underline">
              <RefreshCw size={16} /> Refresh records
            </a>
          </div>
        ) : data.items.length ? <CleanupForm key={data.version + notice} data={data} /> : (
          <div className="rounded-2xl border border-[#dce5df] bg-white px-5 py-12 text-center">
            <CheckCircle2 size={32} className="mx-auto mb-3 text-emerald-800" />
            <h2 className="text-xl font-extrabold">No records left to delete</h2>
            <p className="mt-2 text-sm text-[#52695f]">You can now add cars in Fleet and create accounts in Users.</p>
          </div>
        )}
      </main>
    </div>
  );
}
