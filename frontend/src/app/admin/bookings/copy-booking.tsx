"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ArrowUpRight, MessageCircle, X } from "lucide-react";
import { paymentRequestPath, type MessageOptions, type MessageKind } from "@/lib/payment-request";
import { formatSen, parseSen } from "@/lib/payments";
import { dayLabel } from "@/lib/format-trip";
import { Attachment } from "./whatsapp-attachment";

type SharingOptions = MessageOptions & { canManageSetup: boolean };

function SharingForm({ options }: { options: SharingOptions }) {
  const { booking, number, hasPayments, canConfirm, hasQR, transfer, canManageSetup } = options;
  const { name, reference, vehicleName, status, trip, summary } = booking;
  const [kind, setKind] = useState<MessageKind>(hasPayments ? "receipt" : "request");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const canRequest = status !== "cancelled" && summary.balance > 0;
  const sen = parseSen(amount);
  const valid = sen !== null && sen <= summary.balance;
  const setup = hasQR || transfer !== null;
  const requestUrl = kind === "request" && canRequest && valid && number && transfer && !busy
    ? paymentRequestPath(options, amount, "text")
    : undefined;
  const field = "mt-1.5 h-11 w-full rounded-xl border border-[#becdc6] bg-white px-3 text-base font-medium";
  return (
    <div className="grid min-w-0 gap-4">
      <div className="rounded-xl bg-[#f0f6f2] p-4 leading-relaxed wrap-anywhere">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <strong className="text-base">{name}</strong>
          {number && <span className="font-bold tabular-nums">+{number}</span>}
        </div>
        {!number && <p className="text-amber-900">Check the customer’s country code before sharing.</p>}
        <div>{vehicleName} · <span className="font-mono">{reference}</span></div>
        <p className="text-xs text-[#52695f]">{dayLabel(trip.pickupDate)} · {trip.pickupTime} → {dayLabel(trip.returnDate)} · {trip.returnTime}</p>
        <div className="mt-3 flex flex-wrap justify-between gap-1 border-t border-[#d5e3da] pt-2 font-bold">
          <span>Rental balance</span><span>{formatSen(summary.balance)}</span>
        </div>
      </div>
      {(canRequest || hasPayments) && <>
        <label className="block font-bold">
          Document
          <select className={field} value={kind} disabled={busy} onChange={event => setKind(event.target.value as MessageKind)}>
            {canRequest && <option value="request">Payment request</option>}
            {hasPayments && <option value="receipt">Payment receipt</option>}
            {hasPayments && status !== "cancelled" && <option value="invoice">Invoice</option>}
          </select>
        </label>
        {kind === "request" && <>
          <div>
            <div className="flex items-end gap-2">
              <label className="min-w-0 flex-1 font-bold">
                Booking deposit (RM)
                <input className={field} inputMode="decimal" maxLength={16} placeholder="0.00" autoComplete="off"
                  value={amount} disabled={busy} onChange={event => setAmount(event.target.value)} />
              </label>
              <button className="min-h-11 rounded-xl border border-[#bfd2c8] px-3 text-xs font-extrabold hover:bg-[#edf4ef]"
                type="button" disabled={busy} onClick={() => setAmount((summary.balance / 100).toFixed(2))}>Full balance</button>
            </div>
            {amount && !valid ? <p role="alert" className="mt-2 text-xs font-bold text-red-800">
              Enter RM 0.01 to {formatSen(summary.balance)} with up to two decimal places.
            </p> : <p className="mt-2 text-xs leading-relaxed text-[#52695f]">
              {valid ? formatSen(summary.balance - sen) + " left on the rental after payment." : "Choose an amount towards the rental."}
              {" "}The refundable security deposit is separate.
            </p>}
          </div>
          {setup ? <div className="border-l-2 border-[#8abd74] pl-3 text-xs leading-relaxed wrap-anywhere">
            {transfer && <p>{transfer.bank} · {transfer.holder} · {transfer.account}</p>}
            {hasQR && !valid && <p>Enter an amount to prepare your QR and booking details.</p>}
            {canManageSetup && <a href="/admin/payments/setup" className="font-bold underline underline-offset-2">
              {hasQR ? "Payment setup" : "Add a payment QR"}
            </a>}
          </div> : <div className="rounded-xl bg-amber-50 p-4 leading-relaxed text-amber-950">
            {canManageSetup ? <>
              Upload a merchant QR to share a payment image or save a bank account for text requests.
              <a href="/admin/payments/setup" className="mt-1 block font-bold underline">Set up payment details</a>
            </> : "Ask an administrator to add the bank account or merchant QR before requesting payment."}
          </div>}
          {hasQR && valid && <Attachment key={"qr-" + amount} options={options} kind="request"
            media="qr" amount={amount} disabled={busy} onBusy={setBusy} />}
          {hasQR && requestUrl && <a href={requestUrl} target="_blank" rel="noopener noreferrer"
            className="inline-flex min-h-9 items-center justify-center gap-1 text-xs font-bold hover:underline">
            Open bank details in WhatsApp without QR <ArrowUpRight size={14} aria-hidden="true" />
          </a>}
          {!hasQR && transfer && number && <div>
            <a href={requestUrl} target="_blank" rel="noopener noreferrer" aria-disabled={!requestUrl}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#146544] px-4 font-extrabold text-white hover:bg-[#105137] aria-disabled:cursor-not-allowed aria-disabled:bg-[#dce8e1] aria-disabled:text-[#52695f]">
              <MessageCircle size={18} aria-hidden="true" /> Request payment <ArrowUpRight size={15} aria-hidden="true" />
            </a>
            <p className="mt-2 text-xs leading-relaxed text-[#52695f]">
              Opens the customer’s WhatsApp chat with the booking, amount and bank details. Review the message and tap Send.
            </p>
          </div>}
        </>}
        {(kind !== "request" || setup) && <Attachment key={kind + "-" + amount} options={options} kind={kind}
          amount={kind === "request" ? amount : ""} disabled={busy || (kind === "request" && !valid)} onBusy={setBusy} />}
        {!hasPayments && <p className="text-xs leading-relaxed text-[#52695f]">
          Verify the transfer and record the payment to share an invoice or receipt.
        </p>}
      </>}
      {canConfirm && number && <div className="border-t border-[#dce5df] pt-3">
        <a href={"/admin/bookings/whatsapp?reference=" + encodeURIComponent(reference)}
          target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center gap-1 font-bold hover:underline">
          Open confirmation in WhatsApp <ArrowUpRight size={15} aria-hidden="true" />
        </a>
        <p className="text-xs text-[#52695f]">Booking details only. Review the text in WhatsApp before sending.</p>
      </div>}
    </div>
  );
}

function Composer({ reference, dismiss }: { reference: string; dismiss: () => void }) {
  const title = useId();
  const ref = useRef<HTMLDialogElement>(null);
  const [options, setOptions] = useState<SharingOptions>();
  const [error, setError] = useState("");
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    const control = new AbortController();
    async function load() {
      try {
        const response = await fetch("/admin/bookings/whatsapp/options?reference=" + encodeURIComponent(reference), {
          cache: "no-store", signal: control.signal,
        });
        const data = await response.json();
        if (control.signal.aborted) return;
        if (response.ok && data.booking?.reference === reference) setOptions(data);
        else setError(data?.error || "Couldn’t load the booking. Reopen WhatsApp to try again.");
      } catch {
        if (!control.signal.aborted) setError("Couldn’t load the booking. Check your connection and try again.");
      }
    }
    void load();
    return () => { control.abort(); dialog.close(); };
  }, [reference]);
  return (
    <dialog ref={ref} aria-labelledby={title} onCancel={dismiss}
      className="m-auto max-h-[92dvh] w-[calc(100%-1.5rem)] max-w-md overflow-y-auto overscroll-contain rounded-2xl bg-white text-left text-sm font-normal text-[#102e26] shadow-2xl backdrop:bg-[#091d17]/55">
      <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-[#e0ebe4] bg-white px-5 py-2">
        <MessageCircle aria-hidden="true" size={21} className="text-[#207451]" />
        <h2 id={title} className="flex-1 text-lg font-extrabold tracking-tight">Send via WhatsApp</h2>
        <button type="button" onClick={dismiss} aria-label="Close WhatsApp" className="grid size-11 place-items-center rounded-full hover:bg-[#eff5f1]">
          <X size={20} />
        </button>
      </div>
      <div className="p-5">
        {error ? <p role="alert">{error}</p> : options ? <SharingForm options={options} /> :
          <p role="status">Checking the booking and latest balance…</p>}
      </div>
    </dialog>
  );
}

export function SendWhatsApp({ reference }: { reference: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog"
        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#b8d8c5] bg-[#ebf8ef] px-4 text-sm font-extrabold text-[#145436] hover:bg-[#dcf3e4]">
        <MessageCircle size={17} aria-hidden="true" /> Send via WhatsApp
      </button>
      {open && <Composer key={reference} reference={reference} dismiss={() => setOpen(false)} />}
    </>
  );
}
