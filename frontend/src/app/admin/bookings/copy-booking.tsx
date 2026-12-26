"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

export function CopyBooking({ text }: { text: string }) {
  const [state, setState] = useState<"ready" | "copied" | "select">("ready");
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("select");
    }
  }
  return (
    <div>
      <button type="button" onClick={copy} className="flex min-h-11 items-center gap-2 rounded-xl border border-[#ccdcd4] px-4 font-bold hover:bg-[#eff5f1]">
        {state === "copied" ? <Check size={16} /> : <Copy size={16} />}
        <span aria-live="polite">{state === "copied" ? "Copied for WhatsApp" : "Copy for WhatsApp"}</span>
      </button>
      {state === "select" && <label className="mt-3 block">Select and copy the confirmation
        <textarea readOnly value={text} onFocus={event => event.target.select()}
          className="mt-2 block h-36 w-full rounded-xl border p-3" />
      </label>}
    </div>
  );
}
