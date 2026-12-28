"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Trash2, X } from "lucide-react";
import { selectionIssue, type CleanupKind, type CleanupSnapshot } from "@/lib/cleanup";
import { removeRecord, reviewRecord } from "./actions";
import { RecordDetails } from "./record-details";

type Target = { kind: CleanupKind; id: string };
const OpenReview = createContext<((target: Target) => void) | null>(null);
const names = { booking: "booking", car: "car", block: "service block", user: "user account" };
const effects = {
  booking: "This deletes the entire booking and its payment history, invoices, receipts, handovers and WhatsApp logs. It frees the dates. No money will be refunded and sent messages will remain in the customer’s chat.",
  car: "This removes the vehicle from the fleet and deletes its uploaded photos.",
  block: "This releases the blocked dates for new bookings.",
  user: "This signs the user out on all devices and deletes their account.",
};
const failures = {
  invalid: "This deletion could not be verified. Close this window and review the record again.",
  stale: "This record has changed. Nothing was deleted. Refresh the list and review it again.",
  linked: "This car has linked bookings or service blocks. Review those records before deleting the car.",
  sending: "A WhatsApp message is being sent for this booking. Try again in two minutes.",
  offline: "Couldn’t verify the result. Refresh the list before trying again.",
};

export function DeleteRecord({ kind, id, label, compact }: Target & { label: string; compact?: boolean }) {
  const open = useContext(OpenReview);
  if (!open) return null;
  const title = "Delete " + kind + " " + label;
  return (
    <button type="button" aria-label={title} title={title} aria-haspopup="dialog"
      className={"gm-delete" + (compact ? " gm-delete-icon" : "")}
      onClick={() => open({ kind, id })}>
      <Trash2 size={16} aria-hidden="true" />{!compact && "Delete"}
    </button>
  );
}

function DeleteDialog({ target, dismiss, done }: { target: Target; dismiss: () => void; done: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [data, setData] = useState<CleanupSnapshot | null>(null);
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [saving, setSaving] = useState(false);
  const key = target.kind + ":" + target.id;

  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    let cancelled = false;
    reviewRecord(key).then(result => {
      if (cancelled) return;
      if (result?.items.length === 1 && result.items[0].key === key) setData(result);
      else setError("This record is no longer available. Refresh the list.");
    }).catch(() => {
      if (!cancelled) setError("Couldn’t load the record. Nothing was deleted. Please try again.");
    });
    return () => { cancelled = true; dialog.close(); };
  }, [key]);

  const issue = data && selectionIssue(data.items);
  const message = error || (issue ? failures[issue] : "");
  const allowed = !!data && !message;
  async function submit() {
    if (!allowed || confirmation !== "DELETE" || saving) return;
    setSaving(true);
    try {
      const outcome = await removeRecord({ key, version: data.version, confirmation });
      if (outcome === "deleted") {
        done();
        return;
      }
      setError(failures[outcome]);
    } catch {
      setError(failures.offline);
    }
    setSaving(false);
  }

  return (
    <dialog ref={ref} className="gm-delete-dialog" aria-labelledby="delete-heading"
      onCancel={event => { event.preventDefault(); if (!saving) dismiss(); }}>
      <div className="flex items-center gap-3">
        <span className="rounded-xl bg-red-50 p-3 text-red-800"><Trash2 size={20} aria-hidden="true" /></span>
        <h2 id="delete-heading" className="text-xl font-extrabold tracking-tight">Delete {names[target.kind]}?</h2>
      </div>
      {data && <div className="my-4 rounded-xl border border-[#dce5df] bg-[#f4f7f5] p-4">
        <RecordDetails item={data.items[0]} />
      </div>}
      {message ? <p role="alert" className="my-4 rounded-xl bg-amber-50 p-3 font-bold text-amber-950">{message}</p>
        : !data ? <p className="my-5" role="status">Checking the record…</p>
        : <p>{effects[target.kind]} <strong>This cannot be undone.</strong></p>}
      <form action={submit}>
        {allowed && <label className="mt-4 block font-bold">Type DELETE to confirm
          <input className="mt-2 block h-11 w-full rounded-xl border border-[#b7c9bf] px-3 text-base tracking-widest"
            required pattern="DELETE" autoComplete="off" spellCheck={false}
            value={confirmation} onChange={event => setConfirmation(event.target.value)} disabled={saving} />
        </label>}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" disabled={saving} onClick={dismiss}
            className="min-h-11 rounded-xl border border-[#dce5df] px-4 font-bold hover:bg-[#f4f7f5]">Cancel</button>
          {allowed && <button type="submit" disabled={saving || confirmation !== "DELETE"}
            className="min-h-11 rounded-xl bg-red-800 px-4 font-bold text-white hover:bg-red-900 disabled:cursor-not-allowed disabled:bg-[#e6eee9] disabled:text-[#52695f]">
            {saving ? "Deleting…" : "Delete permanently"}
          </button>}
        </div>
      </form>
    </dialog>
  );
}

// One dialog per list. Only the selected record is loaded for review.
export function ListWorkspace({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<Target | null>(null);
  const [notice, setNotice] = useState("");
  const router = useRouter();
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 5500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  function done(item: Target) {
    setTarget(null);
    setNotice(item.kind === "block" ? "Block released." : "The " + names[item.kind] + " was deleted.");
    // Keep filters, pagination and in-list search. Remove obsolete notices and links to the deleted row.
    const url = new URL(window.location.href);
    const params = url.searchParams;
    const before = params.toString();
    params.delete("notice");
    for (const field of ["reference", "open", "reviewed"]) {
      if (params.get(field) === item.id) {
        params.delete(field);
        params.delete("change");
      }
    }
    if (before !== params.toString()) router.replace(url.pathname + url.search + url.hash, { scroll: false });
  }

  return (
    <div className="staff-workspace">
      <OpenReview.Provider value={item => { setNotice(""); setTarget(item); }}>
        {children}
      </OpenReview.Provider>
      {target && <DeleteDialog target={target} dismiss={() => setTarget(null)} done={() => done(target)} />}
      {notice && <div className="gm-delete-notice" role="status">
        <CheckCircle2 size={18} aria-hidden="true" />{notice}
        <button onClick={() => setNotice("")} aria-label="Dismiss" className="ml-1 p-1"><X size={16} /></button>
      </div>}
    </div>
  );
}
