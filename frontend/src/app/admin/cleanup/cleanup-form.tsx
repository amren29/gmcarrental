"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { CalendarDays, CarFront, Check, Search, Trash2, TriangleAlert, Users, Wrench } from "lucide-react";
import { selectionIssue, type CleanupItem, type CleanupSnapshot } from "@/lib/cleanup";
import { removeSelected } from "./actions";

const groups = [
  { kind: "booking", label: "Bookings and requests", icon: CalendarDays,
    help: "Includes payments, handovers and WhatsApp send logs for each selected booking." },
  { kind: "block", label: "Service blocks", icon: Wrench,
    help: "Removing a block releases its dates. Times are local to Sabah." },
  { kind: "car", label: "Fleet cars", icon: CarFront,
    help: "Includes uploaded photos. To remove a car, also select its bookings and service blocks." },
  { kind: "user", label: "User accounts", icon: Users,
    help: "Selected users will lose access immediately. To keep an account, disable it in Users instead." },
] as const;

function related(item: CleanupItem) {
  return [
    item.payments && (item.payments === 1 ? "1 payment entry" : item.payments + " payment entries"),
    item.handover && "Handover record",
    item.messages && (item.messages === 1 ? "1 WhatsApp log" : item.messages + " WhatsApp logs"),
    item.photos && (item.photos === 1 ? "1 uploaded photo" : item.photos + " uploaded photos"),
  ].filter(Boolean).join(" · ");
}

function RecordDetails({ item }: { item: CleanupItem }) {
  const extra = related(item);
  return (
    <span className="min-w-0 text-sm leading-5 wrap-anywhere">
      <span className="block font-extrabold">{item.title}</span>
      <span className="mt-1 block text-[#52695f]">{item.detail}</span>
      {extra && <span className="mt-1 block font-semibold text-amber-900">{extra}</span>}
    </span>
  );
}

const button = "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 text-sm font-extrabold disabled:cursor-not-allowed disabled:bg-[#e6eee9] disabled:text-[#5d746a]";
const panel = "min-w-0 overflow-hidden rounded-2xl border border-[#dce5df] bg-white";

function Confirm({ cancel }: { cancel: () => void }) {
  const { pending } = useFormStatus();
  const [value, setValue] = useState("");
  return (
    <div className="p-4 sm:p-6">
      <label className="block text-sm font-bold">Type DELETE to confirm
        <input required name="confirmation" pattern="DELETE" autoComplete="off" spellCheck={false}
          value={value} disabled={pending} onChange={e => setValue(e.target.value)}
          className="mt-2 block h-12 w-full rounded-xl border border-[#b7c9bf] px-3 text-base tracking-widest" />
      </label>
      <div className="mt-4 flex flex-wrap gap-3">
        <button className={button + " flex-1 bg-red-800 text-white hover:bg-red-900"}
          type="submit" disabled={pending || value !== "DELETE"}>
          <Trash2 size={17} aria-hidden="true" /> {pending ? "Deleting…" : "Delete permanently"}
        </button>
        <button type="button" onClick={cancel} disabled={pending}
          className={button + " border border-[#dce5df] hover:bg-[#f4f7f5]"}>Cancel</button>
      </div>
    </div>
  );
}

function Review({ selected, version, cancel }: { selected: CleanupItem[]; version: string; cancel: () => void }) {
  return (
    <form action={removeSelected} className={panel + " mx-auto max-w-3xl"}>
      <input type="hidden" name="version" value={version} />
      <div className="border-b border-red-100 bg-red-50 p-4 text-red-950 sm:p-6">
        <h2 className="flex items-center gap-2 text-xl font-extrabold">
          <TriangleAlert size={21} className="shrink-0" /> Review permanent deletion
        </h2>
        <p className="mt-2 text-sm leading-6">
          You cannot undo this. Check every record below, including any linked data.
          {selected.some(item => item.kind === "booking") &&
            " Deleting a booking frees its dates and removes its invoices and receipts from the dashboard. It does not refund money or recall messages."}
          {selected.some(item => item.kind === "user") && " Deleted users will be signed out."}
        </p>
      </div>
      {groups.map(({ kind, label }) => {
        const rows = selected.filter(item => item.kind === kind);
        return rows.length > 0 && (
          <section key={kind} className="border-b border-[#dce5df] px-4 py-4 sm:px-6">
            <h3 className="font-extrabold">{label} ({rows.length})</h3>
            <ul className="mt-2 max-h-72 divide-y divide-[#e7ede9] overflow-y-auto">
              {rows.map(item => (
                <li key={item.key} className="py-2">
                  <input type="hidden" name="key" value={item.key} />
                  <RecordDetails item={item} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      <Confirm cancel={cancel} />
    </form>
  );
}

export function CleanupForm({ data }: { data: CleanupSnapshot }) {
  const [keys, setKeys] = useState(new Set<string>());
  const [review, setReview] = useState(false);
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState<Record<string, number>>({});
  const selected = data.items.filter(item => keys.has(item.key));
  const issue = selectionIssue(selected);
  const filter = query.trim().toLowerCase();
  const visible = data.items.filter(item => (item.title + " " + item.detail).toLowerCase().includes(filter));

  function toggle(rows: CleanupItem[], checked: boolean) {
    const next = new Set(keys);
    for (const row of rows) {
      if (checked) next.add(row.key);
      else next.delete(row.key);
    }
    setKeys(next);
  }

  function changeStep(next: boolean) {
    setReview(next);
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  if (review) return <Review version={data.version} selected={selected} cancel={() => changeStep(false)} />;

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="grid min-w-0 gap-5">
        <div className="relative">
          <Search size={18} className="absolute top-4 left-4 text-[#52695f]" aria-hidden="true" />
          <input type="search" value={query} aria-label="Search records"
            placeholder="Search by name, reference or car ID" onChange={event => { setQuery(event.target.value); setShown({}); }}
            className="h-12 w-full min-w-0 rounded-xl border border-[#becdc6] bg-white pr-3 pl-11 text-base" />
        </div>
        {!visible.length && <p role="status" className={panel + " p-6"}>No matching records. Try a different search.</p>}
        {groups.map(({ kind, label, icon: Icon, help }) => {
          const rows = visible.filter(item => item.kind === kind);
          if (!rows.length) return null;
          const current = rows.slice(0, shown[kind] ?? 100);
          const all = current.every(item => keys.has(item.key));
          return (
            <section className={panel} key={kind} aria-label={label}>
              <div className="border-b border-[#dce5df] px-4 py-4 sm:px-5">
                <div className="flex flex-wrap items-center justify-between gap-x-3">
                  <h2 className="flex items-center gap-2 text-lg font-extrabold tracking-tight">
                    <Icon size={19} aria-hidden="true" /> {label} ({rows.length})
                  </h2>
                  <button type="button" onClick={() => toggle(current, !all)}
                    className="min-h-11 text-sm font-extrabold text-[#146544] hover:underline">
                    {all ? "Deselect" : "Select"} {current.length < rows.length ? "shown (" + current.length + ")" : filter ? "matches" : "all"}
                  </button>
                </div>
                <p className="text-sm leading-5 text-[#52695f]">{help}</p>
              </div>
              <div className="max-h-96 divide-y divide-[#e6eee9] overflow-y-auto">
                {current.map(item => (
                  <label key={item.key} className={"flex cursor-pointer items-start gap-3 px-4 py-4 sm:px-5 " +
                    (keys.has(item.key) ? "bg-[#eef6f0]" : "hover:bg-[#f7faf8]")}>
                    <input type="checkbox" checked={keys.has(item.key)}
                      className="mt-0.5 size-5 shrink-0 cursor-pointer accent-[#146544]"
                      onChange={event => toggle([item], event.target.checked)} />
                    <RecordDetails item={item} />
                  </label>
                ))}
                {current.length < rows.length && (
                  <button type="button" className="min-h-12 w-full text-sm font-bold text-[#146544] hover:bg-[#f4f7f5]"
                    onClick={() => setShown({ ...shown, [kind]: current.length + 100 })}>
                    Show more ({rows.length - current.length} remaining)
                  </button>
                )}
              </div>
            </section>
          );
        })}
      </div>
      <aside className={panel + " sticky bottom-2 p-4 shadow-md lg:top-5 lg:p-5 lg:shadow-none"}>
        <div className="flex items-center justify-between gap-2">
          <h2 aria-live="polite" className="text-lg font-extrabold">{selected.length} selected</h2>
          <button type="button" disabled={!keys.size} onClick={() => setKeys(new Set())}
            className="min-h-10 text-sm font-bold text-[#146544] hover:underline disabled:opacity-50">Clear selection</button>
        </div>
        <dl className="mt-2 mb-4 hidden divide-y divide-[#e6eee9] text-sm lg:block">
          {groups.map(group => (
            <div key={group.kind} className="flex justify-between py-3">
              <dt>{group.label}</dt><dd className="font-bold">{selected.filter(item => item.kind === group.kind).length}</dd>
            </div>
          ))}
        </dl>
        {keys.size > 2000 && <p role="alert" className="mb-3 text-sm font-bold text-red-900">Select up to 2,000 records at a time.</p>}
        {issue && <p role="alert" className="mb-3 rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-950">
          {issue === "linked" ? "A car still has bookings or blocks. Select them too, or deselect the car."
            : "A WhatsApp send is in progress. Deselect that booking or refresh in two minutes."}
        </p>}
        <button type="button" disabled={!keys.size || keys.size > 2000 || !!issue} onClick={() => changeStep(true)}
          className={button + " w-full bg-[#102e26] text-white hover:bg-[#20493d]"}>
          <Check size={18} aria-hidden="true" /> Review deletion
        </button>
      </aside>
    </div>
  );
}
