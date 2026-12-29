"use client";

import { useState, useTransition, type FormEvent } from "react";
import { ChevronDown, MessageCircle } from "lucide-react";
import { updateAlertSettings } from "./actions";

type Props = { number: string; enabled: boolean; ready: boolean; revision: number; setupHint: string };

export function AlertSettings({ number, enabled, ready, revision, setupHint }: Props) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const status = !enabled ? "Off" : ready ? "On" : "Setup required";
  const badge = !enabled ? "bg-[#eef3f0] text-[#52695f]" : ready
    ? "bg-[#e2f5d6] text-[#176146]" : "bg-amber-100 text-amber-950";

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    const recipient = String(form.get("number") ?? "").trim();
    const subscribe = form.has("enabled");
    setSaved(false);
    setError("");
    startTransition(async () => {
      try {
        const problem = await updateAlertSettings(recipient, subscribe, revision);
        if (problem) setError(problem);
        else setSaved(true);
      } catch {
        setError("Couldn’t confirm the change. Refresh to check your settings.");
      }
    });
  }

  return (
    <details className="group mt-4 rounded-2xl border border-[#dce5df] bg-white text-sm">
      <summary className="flex min-h-13 cursor-pointer list-none items-center gap-2 px-4 py-3 font-extrabold sm:px-5 [&::-webkit-details-marker]:hidden">
        <MessageCircle aria-hidden="true" className="shrink-0 text-[#176146]" size={19} />
        WhatsApp alerts
        <span className={"ml-auto rounded-full px-2.5 py-1 text-center text-xs font-bold " + badge}>{status}</span>
        <ChevronDown aria-hidden="true" className="shrink-0 group-open:rotate-180" size={17} />
      </summary>
      <form method="post" autoComplete="off" key={revision} onSubmit={save} onChange={() => {
        setSaved(false);
        setError("");
      }} className="grid min-w-0 gap-4 border-t border-[#e5ece7] p-4 sm:p-5">
        <p className="leading-relaxed text-[#52695f]">
          Get a WhatsApp alert for each new enquiry. Only the reference is shared. Open this inbox for customer details.
        </p>
        {!ready && (
          <div className="rounded-xl bg-amber-50 px-4 py-3 leading-relaxed text-amber-950">
            <p className="font-bold">WhatsApp alerts cannot send yet.</p>
            {setupHint} You can save your number now. Enabled alerts will start with new enquiries after setup.
          </div>
        )}
        <fieldset disabled={pending} className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_auto] lg:items-center lg:gap-6">
          <div>
            <label className="block font-bold">Admin WhatsApp number
              <input type="tel" name="number" maxLength={32} defaultValue={number ? "+" + number : ""}
                placeholder="01… or +country code" aria-describedby="recipient-hint"
                className="mt-1.5 block h-11 w-full min-w-0 rounded-xl border border-[#becdc6] px-3 text-base font-medium" />
            </label>
            <p id="recipient-hint" className="mt-1.5 text-xs text-[#52695f]">Private recipient. Use a different number from the sender.</p>
          </div>
          <div>
            <label className="flex cursor-pointer items-center gap-2 font-bold">
              <input type="checkbox" name="enabled" defaultChecked={enabled} className="size-5 shrink-0" aria-describedby="alert-consent" />
              Enable WhatsApp alerts
            </label>
            <p id="alert-consent" className="mt-1.5 leading-relaxed text-[#52695f]">
              By enabling alerts, you confirm this recipient agreed to receive them.
            </p>
          </div>
          <button type="submit" disabled={pending}
            className="min-h-11 rounded-xl bg-[#d3fa62] px-4 font-extrabold hover:bg-[#c4ed48] disabled:opacity-50">
            {pending ? "Saving…" : "Save alert settings"}
          </button>
        </fieldset>
        {error && <p role="alert" className="font-semibold text-red-900">{error}</p>}
        {saved && <p role="status" className="font-semibold text-[#176146]">Alert settings saved.</p>}
      </form>
    </details>
  );
}
