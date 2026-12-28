"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, MessageCircle } from "lucide-react";

type Draft = { number: string; text: string; version: string; reference: string };

function ReminderDialog({ reference, close }: { reference: string; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState<Draft>();
  const [error, setError] = useState("");
  const path = "/admin/payments/reminder?reference=" + encodeURIComponent(reference);

  useEffect(() => {
    const element = dialog.current!;
    const controller = new AbortController();
    element.showModal();
    async function preview() {
      try {
        const response = await fetch(path, { cache: "no-store", signal: controller.signal });
        const data = await response.json();
        if (controller.signal.aborted) return;
        if (!response.ok || data.reference !== reference || !data.version || !data.text || !data.number) {
          setError(data.error || "Couldn’t verify the reminder. Refresh the booking and try again.");
          return;
        }
        setDraft(data);
      } catch {
        if (!controller.signal.aborted) setError("Couldn’t check the balance. Close this reminder and try again.");
      }
    }
    void preview();
    return () => { controller.abort(); element.close(); };
  }, [path, reference]);

  return (
    <dialog ref={dialog} className="gm-delete-dialog text-left" aria-label="Balance reminder"
      onCancel={event => { event.preventDefault(); close(); }}>
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#eff8dc] text-[#155239]">
          <MessageCircle size={19} aria-hidden="true" />
        </span>
        <h2 className="text-xl font-extrabold tracking-tight">Balance reminder</h2>
      </div>
      {draft ? <>
        <p className="mt-4 text-sm font-bold">WhatsApp · +{draft.number}</p>
        <p className="mt-3 whitespace-pre-wrap rounded-xl bg-[#edf4ee] p-4 text-sm font-medium leading-relaxed">{draft.text}</p>
        <p className="mt-3 text-xs font-medium leading-5 text-[#52695f]">
          Check the number and balance. You’ll review the message in WhatsApp before sending.
        </p>
      </> : error ? <p role="alert" className="mt-4 font-semibold text-[#a33831]">{error}</p> :
        <p role="status" className="mt-4 font-medium text-[#52695f]">Checking the latest balance…</p>}
      <div className="mt-5 flex flex-wrap justify-end gap-2 font-bold">
        <button type="button" className="min-h-11 rounded-xl border border-[#d6dfd9] px-4 hover:bg-[#f3f7f4]"
          onClick={close}>Cancel</button>
        {draft && <a href={path + "&version=" + encodeURIComponent(draft.version)} target="_blank" rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-[#d3fa62] px-4 font-extrabold text-[#102e26] hover:bg-[#c4ed48]">
          Open WhatsApp <ArrowUpRight size={16} aria-hidden="true" />
        </a>}
      </div>
    </dialog>
  );
}

export function BalanceReminder({ reference, compact = false }: { reference: string; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" aria-haspopup="dialog" title="Remind via WhatsApp"
      aria-label={compact ? "Remind " + reference : undefined}
      className={"inline-flex shrink-0 items-center justify-center gap-2 rounded-[10px] border border-[#c7dcd0] bg-[#f3f8f4] text-[13px] font-extrabold text-[#155239] hover:bg-[#e2f0e6] " +
        (compact ? "size-[38px]" : "min-h-11 px-3")}
      onClick={() => setOpen(true)}>
      <MessageCircle size={17} aria-hidden="true" />
      {!compact && "Remind via WhatsApp"}
    </button>
    {open && <ReminderDialog key={reference} reference={reference} close={() => setOpen(false)} />}
  </>;
}
