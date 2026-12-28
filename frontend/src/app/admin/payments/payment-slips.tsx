"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowUpRight, ChevronDown, Download, Paperclip, RefreshCw, Trash2, Upload } from "lucide-react";
import type { PaymentSlipList } from "@/lib/server/payment-slips";

const endpoint = "/admin/payments/slips";
const sabahTime = new Intl.DateTimeFormat("en-GB", {
  day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
  hourCycle: "h23", timeZone: "Asia/Kuching",
});
const refreshMessage = "Couldn’t verify payment slips. Refresh the list before trying again.";
type Slip = PaymentSlipList["slips"][number];

async function readResult(response: Response, reference: string): Promise<PaymentSlipList> {
  const result = await response.json().catch(() => null);
  if (!response.ok || result?.reference !== reference || !Array.isArray(result.slips)) {
    throw new Error(typeof result?.error === "string" ? result.error : refreshMessage);
  }
  return result;
}

function DeleteSlip({ slip, reference, busy, cancel, confirm }: {
  slip: Slip; reference: string; busy: boolean; cancel: () => void; confirm: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return <dialog ref={dialog} className="gm-delete-dialog" aria-labelledby="slip-confirm"
    onCancel={event => { event.preventDefault(); if (!busy) cancel(); }}>
    <h2 id="slip-confirm" className="text-xl font-extrabold">Delete slip?</h2>
    <p className="mt-3 font-bold">{reference} · {slip.note || "Payment slip"}</p>
    <p className="mt-1 text-[#52695f]">Uploaded {sabahTime.format(new Date(slip.createdAt))} · Sabah time</p>
    <p className="mt-3">This permanently removes the image. The booking and recorded payments stay unchanged.</p>
    <div className="mt-5 flex flex-wrap justify-end gap-2 font-bold">
      <button type="button" disabled={busy} onClick={cancel} className="min-h-11 rounded-xl border border-[#d6dfd9] px-4">Cancel</button>
      <button type="button" disabled={busy} onClick={confirm}
        className="min-h-11 rounded-xl bg-[#a33831] px-4 text-white hover:bg-[#8e2d27] disabled:opacity-60">
        {busy ? "Deleting…" : "Delete slip"}
      </button>
    </div>
  </dialog>;
}

export function PaymentSlips({ reference }: { reference: string }) {
  const [open, setOpen] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [list, setList] = useState<PaymentSlipList>();
  const [selected, setSelected] = useState<Slip>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const pending = useRef(false);
  const url = endpoint + "?reference=" + encodeURIComponent(reference);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(url, { cache: "no-store", signal: controller.signal });
        const result = await readResult(response, reference);
        if (!controller.signal.aborted) setList(result);
      } catch (reason) {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : refreshMessage);
      }
    }
    void load();
    return () => controller.abort();
  }, [open, reference, refresh, url]);

  function reset() {
    setList(undefined);
    setError("");
    setNotice("");
    setSelected(undefined);
    setRefresh(value => value + 1);
  }

  async function save(form?: HTMLFormElement) {
    if (pending.current || (!form && !selected)) return;
    pending.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const options = form ? { method: "POST", body: new FormData(form) } : {
        method: "DELETE", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference, id: selected!.id }),
      };
      const result = await readResult(await fetch(endpoint, options), reference);
      setList(result);
      form?.reset();
      setNotice(form ? "Slip uploaded. Verify the transfer with your bank before recording payment." : "Slip deleted.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : refreshMessage);
    } finally {
      setSelected(undefined);
      pending.current = false;
      setBusy(false);
    }
  }

  function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const file = new FormData(form).get("file");
    if (!(file instanceof File) || !file.size || file.size > 3 * 1024 * 1024 ||
        !["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setNotice("");
      setError("Choose a JPG, PNG or WebP image up to 3 MB.");
      return;
    }
    void save(form);
  }

  const current = list?.reference === reference ? list : undefined;
  return (
    <div className="@container mt-4 min-w-0 rounded-2xl border border-[#dce5df] bg-white text-sm">
      <button type="button" aria-expanded={open} aria-controls="slips-panel" disabled={busy}
        onClick={() => { reset(); setOpen(!open); }}
        className="flex min-h-14 w-full items-center gap-2.5 rounded-2xl px-4 py-3 text-left font-extrabold hover:bg-[#f5f8f6] sm:px-6">
        <Paperclip size={18} aria-hidden="true" /> Payment slips
        <ChevronDown size={18} aria-hidden="true" className={"ml-auto transition-transform " + (open ? "rotate-180" : "")} />
      </button>
      <section id="slips-panel" aria-label="Booking payment slips" hidden={!open} className="border-t border-[#e5ece7] p-4 sm:px-6">
        <p className="text-[#52695f]">Private to staff. Verify each transfer with your bank. Uploading a slip never changes the balance.</p>
        {!current && !error && open && <p role="status" className="mt-3">Loading slips…</p>}
        {current && current.slips.length < current.limit && (
          <form onSubmit={upload} method="post" encType="multipart/form-data" autoComplete="off">
            <input type="hidden" name="reference" value={reference} />
            <fieldset disabled={busy} className="mt-4 grid min-w-0 items-end gap-3 font-bold @2xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
              <label className="min-w-0">Choose slip image
                <input type="file" name="file" required accept="image/jpeg,image/png,image/webp" aria-describedby="slip-limits"
                  className="mt-1.5 block h-11 w-full min-w-0 truncate rounded-xl border border-[#becdc6] bg-white text-sm font-medium file:mr-2 file:h-full file:bg-[#edf4ee] file:px-3 file:font-bold" />
              </label>
              <label className="min-w-0">Transfer reference (optional)
                <input name="note" type="text" maxLength={80} placeholder="Transaction ID"
                  className="mt-1.5 block h-11 w-full rounded-xl border border-[#becdc6] px-3 text-base font-medium" />
              </label>
              <button type="submit" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#d3fa62] px-4 font-extrabold hover:bg-[#c4ed48] disabled:opacity-60">
                <Upload size={16} aria-hidden="true" />{busy && !selected ? "Uploading…" : "Upload slip"}
              </button>
            </fieldset>
            <p id="slip-limits" className="mt-2 text-xs leading-5 text-[#52695f]">JPG, PNG or WebP · 3 MB per image · Up to five per booking. Crop out unrelated account information.</p>
          </form>
        )}
        {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 font-semibold text-red-900">{error}</p>}
        {notice && <p role="status" className="mt-3 rounded-xl bg-emerald-50 p-3 font-semibold text-emerald-950">{notice}</p>}
        {(current || error) && <div className="mt-3 flex flex-wrap items-center justify-between text-[13px] font-semibold">
          {current && <span>{current.slips.length} of {current.limit} slips attached</span>}
          <button type="button" disabled={busy} onClick={reset} className="inline-flex min-h-11 items-center gap-1.5 text-[#155239] hover:underline">
            <RefreshCw size={14} aria-hidden="true" /> Refresh slips
          </button>
        </div>}
        {current && current.slips.length > 0 && <ul className="divide-y divide-[#e5ece7] border-t border-[#e5ece7]">
          {current.slips.map(slip => {
            const src = url + "&id=" + encodeURIComponent(slip.id);
            return <li key={slip.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3">
              <div className="min-w-0 flex-1 basis-60 wrap-anywhere">
                <strong>{slip.note || "Payment slip"}</strong>
                <p className="mt-1 text-xs text-[#52695f]">{slip.by} · {sabahTime.format(new Date(slip.createdAt))} · Sabah time</p>
              </div>
              <div className="flex flex-wrap items-center gap-3 font-bold">
                <a href={src} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 hover:underline">
                  View slip <ArrowUpRight size={16} aria-hidden="true" />
                </a>
                <a href={src} download={reference + "-" + slip.id.slice(0, 8) + ".webp"} aria-label="Download slip"
                  className="grid size-10 place-items-center rounded-xl border border-[#dce5df] hover:bg-[#edf4ee]">
                  <Download size={16} aria-hidden="true" />
                </a>
                {current.canDelete && <button type="button" aria-haspopup="dialog" disabled={busy}
                  className="gm-delete" onClick={() => setSelected(slip)}>
                  <Trash2 size={15} aria-hidden="true" /> Delete slip
                </button>}
              </div>
            </li>;
          })}
        </ul>}
        {selected && current?.canDelete && <DeleteSlip slip={selected} reference={reference} busy={busy}
          cancel={() => setSelected(undefined)} confirm={() => void save()} />}
      </section>
    </div>
  );
}
