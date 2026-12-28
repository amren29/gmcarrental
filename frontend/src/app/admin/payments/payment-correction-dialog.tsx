import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { dayLabel } from "@/lib/format-trip";
import {
  correctionReasonLimit, formatSen, paymentKinds, validCorrectionReason,
  type PaymentDetailData, type PaymentEntry, type PaymentMethod, type PaymentSummary,
} from "@/lib/payments";

export type CorrectionProps = {
  detail: PaymentDetailData;
  entry: PaymentEntry;
  dismiss: () => void;
  corrected: (updated: PaymentDetailData, action: "edit" | "delete") => void;
};

type Change = { action: "delete" } | { action: "edit"; amount: string; paidOn: string; method: PaymentMethod };
type Props = CorrectionProps & {
  change: Change;
  next: PaymentSummary | null;
  disabled?: boolean;
  children: ReactNode;
};

export function PaymentCorrectionDialog({ detail, entry, dismiss, corrected, change, next, disabled, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reason, setReason] = useState("");
  const validReason = validCorrectionReason(reason.trim());
  const { reference, name, summary } = detail.booking;
  const security = entry.kind === "security" || entry.kind === "release";
  const editing = change.action === "edit";
  const Icon = editing ? Pencil : Trash2;
  const suggestions = editing ? ["Wrong amount", "Wrong date", "Wrong method"] : ["Duplicate entry", "Wrong booking"];

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!next || disabled || !validReason || pending.current || error) return;
    pending.current = true;
    setBusy(true);
    const { action, ...fields } = change;
    try {
      const response = await fetch("/admin/payments/" + action, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference, entryId: entry.id, version: detail.version, reason: reason.trim(), ...fields }),
      });
      const result: { detail?: PaymentDetailData; error?: string } = await response.json();
      if (!response.ok && result.error) {
        setError(result.error);
        return;
      }
      const updated = result.detail;
      if (!response.ok || updated?.booking.reference !== reference || !(updated.revision > detail.revision) ||
          updated.entries.some(item => item.id === entry.id) !== editing) {
        throw new Error("Unexpected payment response");
      }
      corrected(updated, action);
    } catch {
      setError("Couldn’t verify the change. Refresh the payment history before trying again.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialog} aria-labelledby="payment-correction-heading" className="gm-delete-dialog"
      onCancel={event => {
        event.preventDefault();
        if (!pending.current) dismiss();
      }}>
      <form onSubmit={submit} method="post" autoComplete="off">
        <div className="flex items-center gap-3">
          <span className={"grid size-10 shrink-0 place-items-center rounded-full " + (editing
            ? "bg-[#eff8dc] text-[#155239]" : "bg-[#fff0ef] text-[#a33831]")}>
            <Icon size={19} aria-hidden="true" />
          </span>
          <h2 id="payment-correction-heading" className="text-xl font-extrabold tracking-tight">
            {editing ? "Edit payment" : "Delete payment?"}
          </h2>
        </div>
        <p className="mt-4 font-bold">{name} <span className="ml-1 inline-block font-mono text-xs text-[#52695f]">{reference}</span></p>
        <div className="mt-3 rounded-xl border border-[#dce5df] p-3.5">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 font-extrabold">
            <span>{paymentKinds[entry.kind]}</span><span className="text-lg tabular-nums">{formatSen(entry.amount)}</span>
          </div>
          <p className="text-[#52695f]">{dayLabel(entry.paidOn)} · {entry.method}</p>
          {entry.note && <p className="mt-2 border-t border-[#e5ece7] pt-2">{entry.note}</p>}
        </div>
        <fieldset disabled={busy || !!error} className="min-w-0">
          {children}
          {(editing || next) && <div className="mt-3">
            <label htmlFor="payment-change-reason" className="font-bold">Reason for change</label>
            <span className="ml-2 text-xs text-[#52695f]">Required · Super Admin only</span>
            <input id="payment-change-reason" type="text" required maxLength={correctionReasonLimit}
              className="mt-1.5 block h-11 w-full min-w-0 rounded-xl border border-[#becdc6] px-3 text-base"
              value={reason} onChange={event => setReason(event.target.value)}
              aria-invalid={!!reason && !validReason} placeholder="Type a reason or choose one below" />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {suggestions.map(value => <button key={value} type="button"
                className="min-h-8 rounded-lg border border-[#d6dfd9] px-2.5 text-xs font-bold text-[#155239] hover:bg-[#edf4ee] aria-pressed:border-[#33765e] aria-pressed:bg-[#edf4ee]"
                aria-pressed={reason === value} onClick={() => setReason(value)}>{value}</button>)}
            </div>
            {reason && !validReason && <p role="alert" className="mt-1 text-xs text-red-800">Enter a reason in words or choose one above.</p>}
          </div>}
        </fieldset>
        {next && (
          <div aria-live="polite" className="mt-3 rounded-xl bg-[#edf4ee] p-3.5">
            <div className="flex flex-wrap justify-between gap-x-3 text-[#52695f]">
              <span>{security ? "Security held now" : summary.credit ? "Current rental credit" : "Current balance"}</span>
              <span className="tabular-nums">{formatSen(security ? summary.held : summary.credit || summary.balance)}</span>
            </div>
            <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-3 font-extrabold">
              <span>{security ? "New security held" : next.credit ? "New rental credit" : "New balance"}</span>
              <span className="text-lg tabular-nums">{formatSen(security ? next.held : next.credit || next.balance)}</span>
            </div>
            <p className="mt-2 border-t border-[#d3dfd7] pt-2 text-xs font-semibold text-[#52695f]">
              {security ? "The rental balance stays the same." : "Paid towards rental after " + (editing ? "edit" : "deletion") + " · " + formatSen(next.paid)}
            </p>
          </div>
        )}
        {!editing && <p className="mt-4 text-[#52695f]">Only this entry will be removed. The booking stays in place and no money is transferred.</p>}
        {error && <p role="alert" className="mt-3 font-semibold text-[#a33831]">{error}</p>}
        <div className="mt-5 flex flex-wrap justify-end gap-2 font-bold">
          <button type="button" className="min-h-11 rounded-xl border border-[#d6dfd9] px-4 hover:bg-[#f3f7f4] disabled:opacity-60"
            onClick={dismiss} disabled={busy}>{error || (!editing && !next) ? "Close" : "Cancel"}</button>
          {!error && (editing || next) && <button type="submit" disabled={busy || disabled || !next || !validReason}
            className={"min-h-11 rounded-xl px-4 font-extrabold disabled:cursor-not-allowed disabled:opacity-60 " + (editing
              ? "bg-[#d3fa62] text-[#102e26] hover:bg-[#c4ed48]" : "bg-[#a33831] text-white hover:bg-[#8e2d27]")}>
            {editing ? (busy ? "Saving…" : "Save changes") : (busy ? "Deleting…" : "Delete payment")}
          </button>}
        </div>
      </form>
    </dialog>
  );
}
