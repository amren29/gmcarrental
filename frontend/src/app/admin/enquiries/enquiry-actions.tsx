"use client";

import { useRef, useState, useTransition } from "react";
import { Check, RotateCcw, Trash2 } from "lucide-react";
import { updateEnquiry } from "./actions";

const button = "inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-[#cedbd3] bg-white px-3 text-sm font-bold hover:bg-[#eff5ef] disabled:opacity-60";

export function EnquiryActions({ reference, open, canDelete }: {
  reference: string; open: boolean; canDelete: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const title = "delete-" + reference;

  function save(remove: boolean) {
    if (pending || (remove && confirmation !== "DELETE")) return;
    setError("");
    startTransition(async () => {
      try {
        const problem = await updateEnquiry(reference, remove ? "delete" : open ? "resolved" : "open", confirmation);
        if (problem) setError(problem);
      } catch {
        setError("Couldn’t verify the change. Refresh the list before trying again.");
      }
    });
  }

  return (
    <div className="flex max-w-full flex-wrap items-center gap-2">
      <button type="button" disabled={pending} className={button} onClick={() => save(false)}>
        {open ? <Check size={16} aria-hidden="true" /> : <RotateCcw size={16} aria-hidden="true" />}
        {open ? "Mark resolved" : "Reopen"}
      </button>
      {canDelete && <>
        <button type="button" className="gm-delete gm-delete-icon" aria-haspopup="dialog" disabled={pending}
          aria-label={"Delete enquiry " + reference} title="Delete enquiry" onClick={() => {
            setConfirmation("");
            setError("");
            dialog.current?.showModal();
          }}>
          <Trash2 size={16} aria-hidden="true" />
        </button>
        <dialog ref={dialog} aria-labelledby={title} className="gm-delete-dialog"
          onCancel={event => { if (pending) event.preventDefault(); }}>
          <h2 id={title} className="text-xl font-extrabold tracking-tight">Delete enquiry?</h2>
          <p className="mt-3">This permanently removes the message and contact details for <strong>{reference}</strong>. It cannot be undone.</p>
          <form onSubmit={event => { event.preventDefault(); save(true); }}>
            <label className="mt-4 block font-bold">Type DELETE to confirm
              <input autoComplete="off" required pattern="DELETE" disabled={pending} value={confirmation}
                onChange={event => setConfirmation(event.target.value)}
                className="mt-2 block h-11 w-full rounded-xl border border-[#b7c9bf] px-3 text-base tracking-widest" />
            </label>
            {error && <p role="alert" className="mt-3 text-red-900">{error}</p>}
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button type="button" className={button} disabled={pending} onClick={() => dialog.current?.close()}>Cancel</button>
              <button type="submit" disabled={pending || confirmation !== "DELETE"}
                className="min-h-10 rounded-xl bg-red-800 px-4 font-bold text-white hover:bg-red-900 disabled:opacity-50">
                {pending ? "Deleting…" : "Delete permanently"}
              </button>
            </div>
          </form>
        </dialog>
      </>}
      {error && <p role="alert" className="basis-full text-sm text-red-900">{error}</p>}
    </div>
  );
}
