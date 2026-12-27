"use client";

import { useFormStatus } from "react-dom";
import { LoaderCircle } from "lucide-react";

export function SubmitButton({ label, danger = false }: { label: string; danger?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} aria-busy={pending}
      className={"inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-2 rounded-xl px-5 text-sm font-extrabold sm:w-auto " +
        (danger ? "bg-red-800 text-white hover:bg-red-900" : "bg-[#d3fa62] text-[#102e26] hover:bg-[#c4ed48]")}>
      {pending && <LoaderCircle className="animate-spin" size={16} aria-hidden="true" />}
      {pending ? "Saving…" : label}
    </button>
  );
}
