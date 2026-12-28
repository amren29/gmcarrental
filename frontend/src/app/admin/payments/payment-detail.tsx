"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDownLeft, ArrowLeft, ArrowUpRight, CalendarDays, CarFront, Pencil, ReceiptText, ShieldCheck, Trash2,
} from "lucide-react";
import { dayLabel } from "@/lib/format-trip";
import {
  formatSen, paymentKinds, type PaymentDetailData, type PaymentEntry, type PaymentSummary,
} from "@/lib/payments";
import { DeletePaymentDialog } from "./delete-payment-dialog";
import { EditPaymentDialog } from "./edit-payment-dialog";
import type { CorrectionProps } from "./payment-correction-dialog";
import { PaymentForm } from "./payment-form";
import { PaymentSlips } from "./payment-slips";
import { BalanceReminder } from "./balance-reminder";
import { PaymentChanges } from "./payment-changes";
import { DocumentActions } from "./document-actions";
import { SendWhatsApp } from "../bookings/copy-booking";

const recordedAt = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kuching", day: "numeric", month: "short", year: "numeric",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

function RentalSummary({ summary }: { summary: PaymentSummary }) {
  const { balance, total, paid, credit, state } = summary;
  return (
    <section aria-label="Rental charges" className="rounded-2xl bg-[#102e26] p-5 text-white sm:p-6">
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-sm font-semibold">
        <p>Rental and fees</p>
        <span className="rounded-full bg-[#d3fa62] px-3 py-1 text-xs font-extrabold text-[#102e26]">{state}</span>
      </div>
      <dl className="tabular-nums">
        <div className="flex flex-col-reverse gap-1">
          <dt className="text-sm font-medium text-[#c8d7d0]">{credit > 0 ? "Rental credit to refund" : "Rental balance"}</dt>
          <dd className="text-3xl font-extrabold tracking-tight wrap-anywhere sm:text-4xl">{formatSen(credit || balance)}</dd>
        </div>
      </dl>
      {total > 0 && (
        <div aria-hidden="true" className="mt-5 h-1.5 overflow-hidden rounded-full bg-white/15">
          <div className="h-full rounded-full bg-[#d3fa62]" style={{ width: Math.min(100, paid / total * 100) + "%" }} />
        </div>
      )}
      <dl className="tabular-nums">
        <div className="mt-5 flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm">
          <dt className="text-[#c8d7d0]">Rental total</dt><dd className="font-bold">{formatSen(total)}</dd>
        </div>
        <div className="mt-2 flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm">
          <dt className="text-[#c8d7d0]">Paid towards rental</dt><dd className="font-bold">{formatSen(paid)}</dd>
        </div>
      </dl>
      <p className="mt-4 border-t border-white/15 pt-3 text-xs leading-5 text-[#c8d7d0]">
        Booking deposits count towards the rental. Refunds reduce the paid amount.
      </p>
    </section>
  );
}

function SecuritySummary({ summary }: { summary: PaymentSummary }) {
  const { deposit, held, depositDue, returnDue } = summary;
  return (
    <section aria-labelledby="security-heading" className="rounded-2xl border border-[#dce5df] bg-white p-5 sm:p-6">
      <div className="flex items-center gap-2">
        <ShieldCheck size={20} aria-hidden="true" />
        <h2 id="security-heading" className="text-lg font-extrabold tracking-tight">Security deposit</h2>
      </div>
      <p className="mt-1 text-sm text-[#52695f]">Refundable and separate from the rental.</p>
      <dl className="mt-4 space-y-2 text-sm tabular-nums [&>div]:flex [&>div]:flex-wrap [&>div]:justify-between [&>div]:gap-x-3 [&_dd]:font-bold">
        <div><dt>Agreed deposit</dt><dd>{formatSen(deposit)}</dd></div>
        <div><dt>Security held</dt><dd>{formatSen(held)}</dd></div>
        <div className="border-t border-[#e5ece7] pt-3 font-extrabold">
          <dt>{returnDue ? "Due to return" : "Deposit due"}</dt><dd>{formatSen(returnDue || depositDue)}</dd>
        </div>
      </dl>
    </section>
  );
}

function PaymentHistory({ detail, notice, onCorrect }: {
  detail: PaymentDetailData;
  notice: string;
  onCorrect?: CorrectionProps["corrected"];
}) {
  const { entries } = detail;
  const [selected, setSelected] = useState<{ entry: PaymentEntry; action: "edit" | "delete" } | null>(null);
  const Dialog = selected?.action === "edit" ? EditPaymentDialog : DeletePaymentDialog;
  return (
    <section id="payment-history" aria-labelledby="history-heading" className="min-w-0 scroll-mt-24 rounded-2xl border border-[#dce5df] bg-white">
      <div className="flex items-center gap-2 px-5 py-4 sm:px-6">
        <ReceiptText size={19} aria-hidden="true" />
        <h2 id="history-heading" className="text-lg font-extrabold tracking-tight">Payment history</h2>
        <span className="rounded-full bg-[#edf2ee] px-2.5 py-1 text-xs font-bold">{entries.length}</span>
      </div>
      {notice && <p role="status" className="mx-5 mb-4 rounded-xl bg-emerald-50 p-3 text-sm font-bold text-emerald-950">{notice}</p>}
      {entries.length === 0 ? (
        <p className="border-t border-[#e5ece7] p-5 text-sm text-[#52695f] sm:px-6">No payments or refunds recorded yet.</p>
      ) : (
        <ul className="divide-y divide-[#e5ece7] border-t border-[#e5ece7] text-sm">
          {entries.map(entry => {
            const out = entry.kind === "refund" || entry.kind === "release";
            const Icon = out ? ArrowUpRight : ArrowDownLeft;
            const label = formatSen(entry.amount) + " · " + paymentKinds[entry.kind] + " · " + dayLabel(entry.paidOn) + " · " + entry.method;
            return (
              <li key={entry.id} className="flex items-start gap-3 px-5 py-4 sm:px-6">
                <span className={`hidden size-10 shrink-0 place-items-center rounded-full sm:grid ${out ? "bg-orange-50 text-orange-900" : "bg-[#eff8dc]"}`}>
                  <Icon size={18} aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <h3 className="font-extrabold">{paymentKinds[entry.kind]}</h3>
                    <span className={`font-extrabold tabular-nums wrap-anywhere ${out ? "text-orange-900" : "text-[#126044]"}`}>
                      <span className="sr-only">{out ? "Returned" : "Received"} </span>
                      <span aria-hidden="true">{out ? "−" : "+"} </span><span>{formatSen(entry.amount)}</span>
                    </span>
                  </div>
                  <p className="mt-1 font-medium text-[#52695f]"><time dateTime={entry.paidOn}>{dayLabel(entry.paidOn)}</time> · {entry.method}</p>
                  {entry.note && <p className="mt-2 whitespace-pre-wrap wrap-anywhere">{entry.note}</p>}
                  <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                    <p className="text-xs text-[#52695f]">Recorded <time dateTime={entry.createdAt}>{recordedAt.format(new Date(entry.createdAt))}</time> · Sabah time
                      {onCorrect && <span className="inline-block"> · Entry {entry.id.slice(0, 8).toUpperCase()}</span>}
                    </p>
                    {onCorrect && <div className="ml-auto flex flex-wrap gap-2">
                      <button type="button" aria-label={"Edit payment " + label} aria-haspopup="dialog"
                        className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-[10px] border border-[#c7dcd0] bg-[#f3f8f4] px-3 text-[13px] font-bold text-[#155239] hover:bg-[#e2f0e6]"
                        onClick={() => setSelected({ entry, action: "edit" })}>
                        <Pencil size={15} aria-hidden="true" /> Edit
                      </button>
                      <button type="button" className="gm-delete" aria-label={"Delete payment " + label} aria-haspopup="dialog"
                        onClick={() => setSelected({ entry, action: "delete" })}>
                        <Trash2 size={15} aria-hidden="true" /> Delete
                      </button>
                    </div>}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {onCorrect && selected && <Dialog detail={detail} entry={selected.entry} dismiss={() => setSelected(null)} corrected={onCorrect} />}
    </section>
  );
}

type DetailProps = { initial: PaymentDetailData; canCorrect: boolean };

function BookingPayments({ initial, canCorrect }: DetailProps) {
  const router = useRouter();
  const [saved, setSaved] = useState<PaymentDetailData>();
  const [notice, setNotice] = useState("");
  const [correction, setCorrection] = useState("");
  // The revision advances for edits and removals as well as new entries.
  const detail = saved && saved.revision > initial.revision ? saved : initial;
  const { booking, entries, version } = detail;
  const { name, reference, trip, status, summary, vehicleName } = booking;

  return (
    <>
      <nav aria-label="Payment navigation" className="mb-4 flex flex-wrap items-center justify-between gap-x-3 text-sm font-bold">
        <Link href="/admin/payments" prefetch={false} className="inline-flex min-h-11 items-center gap-2 hover:underline"><ArrowLeft size={16} /> All payments</Link>
        <Link href={"/admin/bookings?reference=" + encodeURIComponent(reference)} prefetch={false}
          className="inline-flex min-h-11 items-center gap-2 hover:underline">View booking <ArrowUpRight size={16} /></Link>
      </nav>
      <header className="mb-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Booking payments</h1>
          <span className="flex flex-wrap items-center gap-2 text-sm font-bold">
            <span className="font-mono">{reference}</span>
            <span className="rounded-full bg-[#e1ebe4] px-3 py-1 text-xs capitalize">{status}</span>
          </span>
          {(status !== "cancelled" || entries.length > 0) && <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
            {summary.balance > 0 && <BalanceReminder key={"reminder-" + version} reference={reference} />}
            <SendWhatsApp key={version} reference={reference} />
          </div>}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-[#52695f]">
          {(entries.length > 0 || (canCorrect && detail.revision > 0)) && <a href="#payment-history" className="inline-flex min-h-9 items-center gap-1.5 font-bold text-[#155239] underline underline-offset-4">
            <ReceiptText size={16} aria-hidden="true" /> Payment history ({entries.length})
          </a>}
          <strong className="text-[#102e26] wrap-anywhere">{name}</strong>
          <span className="inline-flex min-w-0 items-center gap-2 wrap-anywhere"><CarFront size={16} className="shrink-0" /> {vehicleName}</span>
          <span className="inline-flex min-w-0 items-center gap-2"><CalendarDays size={16} className="shrink-0" />
            {dayLabel(trip.pickupDate)} · {trip.pickupTime} → {dayLabel(trip.returnDate)} · {trip.returnTime}
          </span>
        </div>
      </header>
      <DocumentActions key={version} detail={detail} />
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_420px] lg:gap-6">
        <div className="grid min-w-0 gap-5">
          <RentalSummary summary={summary} />
          <SecuritySummary summary={summary} />
        </div>
        <PaymentForm key={version} booking={booking} version={version} notice={notice}
          clearNotice={() => setNotice("")} recorded={(next, message) => {
            setSaved(next);
            setCorrection("");
            setNotice(message);
            router.refresh();
          }} />
        <div className="min-w-0 lg:col-span-2">
          <PaymentHistory key={version} detail={detail} notice={correction} onCorrect={canCorrect ? (next, action) => {
            setSaved(next);
            setNotice("");
            const { balance, credit, held } = next.booking.summary;
            setCorrection((action === "edit" ? "Payment updated. " : "Payment deleted. ") +
              (credit ? "Rental credit " + formatSen(credit) : "Rental balance " + formatSen(balance)) +
              " · Security held " + formatSen(held));
            router.refresh();
          } : undefined} />
          <PaymentSlips reference={reference} />
          {canCorrect && <PaymentChanges reference={reference} version={version} />}
        </div>
      </div>
    </>
  );
}

export function PaymentDetail(props: DetailProps) {
  return <BookingPayments key={props.initial.booking.reference} {...props} />;
}
