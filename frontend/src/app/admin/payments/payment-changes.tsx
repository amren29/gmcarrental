"use client";

import { useEffect, useState } from "react";
import { ChevronDown, History, Pencil, RefreshCw, Trash2 } from "lucide-react";
import { dayLabel } from "@/lib/format-trip";
import { formatSen, paymentKinds, type PaymentChange, type PaymentChangeValues } from "@/lib/payments";

const sabahTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kuching", day: "numeric", month: "short", year: "numeric",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});

function Values({ title, values, previous }: {
  title: string;
  values: PaymentChangeValues;
  previous?: PaymentChangeValues;
}) {
  const fields = [
    ["Amount", formatSen(values.amount), previous && values.amount !== previous.amount],
    ["Payment date", dayLabel(values.paidOn), previous && values.paidOn !== previous.paidOn],
    ["Payment method", values.method ?? "Not recorded", previous && values.method !== previous.method],
  ] as const;
  return (
    <div className={"grid gap-2 p-3 @lg:grid-cols-[88px_1fr] @lg:items-center " + (previous ? "bg-[#edf6eb]" : "bg-[#f6f8f6]")}>
      <p className="text-xs font-extrabold text-[#425e51]">{title}</p>
      <dl className="grid min-w-0 gap-1.5 @lg:grid-cols-3 @lg:gap-3">
        {fields.map(([field, value, changed]) => (
          <div key={field} className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 @lg:block">
            <dt className="text-xs text-[#52695f]">{field}</dt>
            <dd className={"tabular-nums wrap-anywhere " + (changed ? "font-extrabold text-[#145539]" : "font-semibold")}>
              {value}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function Change({ change }: { change: PaymentChange }) {
  const { action, actor, changedAt, kind, before, after, entryId } = change;
  const deleted = action === "delete";
  const Icon = deleted ? Trash2 : Pencil;
  return (
    <li className="min-w-0 py-4">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
        <span className={"inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-extrabold " +
          (deleted ? "bg-[#fff0ef] text-[#982d27]" : "bg-[#e3f2e7] text-[#165638]")}>
          <Icon size={13} aria-hidden="true" /> {deleted ? "Deleted" : "Edited"}
        </span>
        <strong className="font-extrabold">{paymentKinds[kind]}</strong>
        <span className="text-xs text-[#52695f]">Entry {entryId.slice(0, 8).toUpperCase()}</span>
      </div>
      <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-[13px] text-[#52695f]">
        <p className="min-w-0 wrap-anywhere">By <strong className="text-[#102e26]">{actor.name}</strong>
          {actor.username ? " @" + actor.username : " · Account ID only"}
        </p>
        <time dateTime={changedAt} className="tabular-nums">{sabahTime.format(new Date(changedAt))} · Sabah time</time>
      </div>
      <p className="mt-2 wrap-anywhere text-[13px] text-[#52695f]">
        <strong className="text-[#102e26]">Reason</strong> · {change.reason ?? "Not recorded"}
      </p>
      <div className="mt-3 divide-y divide-[#dce5df] overflow-hidden rounded-xl border border-[#dce5df]">
        <Values title={deleted ? "Before deletion" : "Before"} values={before} />
        {after && <Values title="After" values={after} previous={before} />}
      </div>
    </li>
  );
}

function HistoryList({ reference, reload }: { reference: string; reload: () => void }) {
  const [changes, setChanges] = useState<PaymentChange[]>();
  const [error, setError] = useState("");
  const [limit, setLimit] = useState(5);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/admin/payments/history?reference=" + encodeURIComponent(reference), {
          cache: "no-store", signal: controller.signal,
        });
        const result = await response.json();
        if (controller.signal.aborted) return;
        if (!response.ok || !Array.isArray(result?.changes)) {
          setError(result?.error ?? "Couldn’t load payment changes. Try again.");
          return;
        }
        setChanges(result.changes);
      } catch {
        if (!controller.signal.aborted) setError("Couldn’t load payment changes. Try again.");
      }
    }
    void load();
    return () => controller.abort();
  }, [reference]);

  if (!changes && !error) return <p role="status" className="py-4 text-[#52695f]">Loading payment changes…</p>;
  return (
    <>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2 text-[13px] text-[#52695f]">
        {error ? <p role="alert" className="text-red-800">{error}</p> :
          <p>{changes?.length ? changes.length + (changes.length === 1 ? " change" : " changes") + " · Newest first" :
            "No payments have been edited or deleted."}</p>}
        <button type="button" onClick={reload} className="inline-flex min-h-11 items-center gap-1.5 font-bold text-[#155239] hover:underline">
          <RefreshCw size={14} aria-hidden="true" /> {error ? "Try again" : "Refresh history"}
        </button>
      </div>
      {changes && changes.length > 0 && <ol className="divide-y divide-[#dce5df] border-t border-[#e5ece7]">
        {changes.slice(0, limit).map((change, index) => (
          <Change key={change.entryId + ":" + index} change={change} />
        ))}
      </ol>}
      {changes && changes.length > limit && <button type="button" onClick={() => setLimit(limit + 5)}
        className="mb-3 min-h-11 w-full rounded-xl border border-[#c7dcd0] font-bold text-[#155239] hover:bg-[#edf6eb]">
        Show older changes ({changes.length - limit})
      </button>}
    </>
  );
}

export function PaymentChanges({ reference, version = "" }: { reference: string; version?: string }) {
  const [open, setOpen] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const id = "changes-" + reference;
  return (
    <div className="@container mt-4 min-w-0 rounded-2xl border border-[#dce5df] bg-white text-sm">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}
        className="flex min-h-14 w-full items-center gap-2.5 rounded-2xl px-4 py-3 text-left font-extrabold hover:bg-[#f5f8f6] sm:px-6">
        <History size={18} aria-hidden="true" className="shrink-0" />
        Payment change history
        <ChevronDown size={18} aria-hidden="true" className={"ml-auto shrink-0 transition-transform " + (open ? "rotate-180" : "")} />
      </button>
      <section id={id} aria-label="Payment changes" hidden={!open} className="border-t border-[#e5ece7] px-4 sm:px-6">
        {open && <HistoryList key={reference + ":" + version + ":" + refresh} reference={reference} reload={() => setRefresh(refresh + 1)} />}
      </section>
    </div>
  );
}
