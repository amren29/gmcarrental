import { useEffect, useRef, useState } from "react";
import { Trash2 } from "lucide-react";
import { dayLabel } from "@/lib/format-trip";
import { afterPaymentRemoval, formatSen, paymentKinds, type PaymentDetailData, type PaymentEntry } from "@/lib/payments";

type Props = {
  detail: PaymentDetailData;
  entry: PaymentEntry;
  dismiss: () => void;
  deleted: (updated: PaymentDetailData) => void;
};

export function DeletePaymentDialog({ detail, entry, dismiss, deleted }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { reference, name, summary } = detail.booking;
  const next = afterPaymentRemoval(detail.booking, entry);
  const security = entry.kind === "security" || entry.kind === "release";

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  async function remove() {
    if (!next || pending.current || error) return;
    pending.current = true;
    setBusy(true);
    try {
      const response = await fetch("/admin/payments/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference, entryId: entry.id, version: detail.version }),
      });
      const result: { detail?: PaymentDetailData; error?: string } = await response.json();
      if (!response.ok && result.error) {
        setError(result.error);
        return;
      }
      const updated = result.detail;
      if (!response.ok || updated?.booking.reference !== reference || !(updated.revision > detail.revision) ||
          updated.entries.some(item => item.id === entry.id)) {
        throw new Error("Unexpected payment response");
      }
      deleted(updated);
    } catch {
      setError("Couldn’t verify the change. Refresh the payment history before trying again.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialog} aria-labelledby="delete-payment-heading" aria-describedby="delete-payment-note"
      className="gm-delete-dialog" onCancel={event => {
        event.preventDefault();
        if (!pending.current) dismiss();
      }}>
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#fff0ef] text-[#a33831]">
          <Trash2 size={19} aria-hidden="true" />
        </span>
        <h2 id="delete-payment-heading" className="text-xl font-extrabold tracking-tight">Delete payment?</h2>
      </div>
      <p className="mt-4 font-bold">{name} <span className="ml-1 inline-block font-mono text-xs text-[#52695f]">{reference}</span></p>
      <div className="mt-3 rounded-xl border border-[#dce5df] p-3.5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 font-extrabold">
          <span>{paymentKinds[entry.kind]}</span><span className="text-lg tabular-nums">{formatSen(entry.amount)}</span>
        </div>
        <p className="text-[#52695f]">{dayLabel(entry.paidOn)} · {entry.method}</p>
        {entry.note && <p className="mt-2 border-t border-[#e5ece7] pt-2">{entry.note}</p>}
      </div>
      {next ? (
        <div className="mt-3 rounded-xl bg-[#edf4ee] p-3.5">
          <div className="flex flex-wrap justify-between gap-x-3 text-[#52695f]">
            <span>{security ? "Security held now" : summary.credit ? "Current rental credit" : "Current balance"}</span>
            <span className="tabular-nums">{formatSen(security ? summary.held : summary.credit || summary.balance)}</span>
          </div>
          <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-3 font-extrabold">
            <span>{security ? "New security held" : next.credit ? "New rental credit" : "New balance"}</span>
            <span className="text-lg tabular-nums">{formatSen(security ? next.held : next.credit || next.balance)}</span>
          </div>
          <p className="mt-2 border-t border-[#d3dfd7] pt-2 text-xs font-semibold text-[#52695f]">
            {security ? "The rental balance stays the same." : "Paid towards rental after deletion · " + formatSen(next.paid)}
          </p>
        </div>
      ) : (
        <p role="alert" className="mt-3 rounded-xl bg-amber-50 p-3 text-amber-950">
          {security ? "This deposit covers a recorded return. Check the deposit return first."
            : "This payment covers a recorded refund. Check the rental refund first."}
        </p>
      )}
      <p id="delete-payment-note" className="mt-4 text-[#52695f]">Only this entry will be removed. The booking stays in place and no money is transferred.</p>
      {error && <p role="alert" className="mt-3 font-semibold text-[#a33831]">{error}</p>}
      <div className="mt-5 flex flex-wrap justify-end gap-2 font-bold">
        <button type="button" className="min-h-11 rounded-xl border border-[#d6dfd9] px-4 hover:bg-[#f3f7f4] disabled:opacity-60"
          onClick={dismiss} disabled={busy}>{error || !next ? "Close" : "Cancel"}</button>
        {next && !error && <button type="button" onClick={remove} disabled={busy}
          className="min-h-11 rounded-xl bg-[#a33831] px-4 text-white hover:bg-[#8e2d27] disabled:opacity-60">
          {busy ? "Deleting…" : "Delete payment"}
        </button>}
      </div>
    </dialog>
  );
}
