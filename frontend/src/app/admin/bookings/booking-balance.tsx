import Link from "next/link";
import { ArrowUpRight, FileText } from "lucide-react";
import { formatSen, type PaymentSummary } from "@/lib/payments";

export function BookingBalance({ reference, summary }: { reference: string; summary: PaymentSummary }) {
  const { paid, balance, credit, held, state, returnDue } = summary;
  return (
    <section aria-label="Payments" className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3 rounded-xl bg-[#f2f7f3] p-3 sm:px-4">
      <span className={"rounded-full px-3 py-1 text-xs font-extrabold " +
        (credit || returnDue ? "bg-violet-100 text-violet-900" :
          balance ? "bg-amber-100 text-amber-900" : "bg-emerald-100 text-emerald-900")}>{state}</span>
      <dl className="flex flex-1 flex-wrap gap-x-6 gap-y-2 text-xs text-[#52695f] tabular-nums [&_dd]:mt-1 [&_dd]:text-sm [&_dd]:font-extrabold [&_dd]:text-[#102e26]">
        <div><dt>Rental paid</dt><dd>{formatSen(paid)}</dd></div>
        <div><dt>{credit ? "Rental credit" : "Rental balance"}</dt><dd>{formatSen(credit || balance)}</dd></div>
        <div><dt>Security held</dt><dd>{formatSen(held)}</dd></div>
        {returnDue > 0 && <div><dt>Security to return</dt><dd>{formatSen(returnDue)}</dd></div>}
      </dl>
      <Link href={"/admin/payments?reference=" + encodeURIComponent(reference) + "#documents"} prefetch={false}
        className="inline-flex min-h-11 items-center gap-1.5 font-bold hover:underline">
        <FileText size={16} aria-hidden="true" /> Customer PDFs
      </Link>
      <Link href={"/admin/payments?reference=" + encodeURIComponent(reference)} prefetch={false}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[#102e26] px-4 font-bold text-white hover:bg-[#244b40]">
        Manage payments <ArrowUpRight size={16} aria-hidden="true" />
      </Link>
    </section>
  );
}
