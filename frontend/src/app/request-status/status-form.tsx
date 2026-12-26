"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowRight, CalendarCheck, CalendarX, Clock, Search } from "lucide-react";

const statusInfo = {
  pending: {
    title: "Pending", icon: Clock,
    message: "Your request is awaiting review. Check back here for confirmation before travelling to the pickup point.",
  },
  confirmed: {
    title: "Confirmed", icon: CalendarCheck,
    message: "Your car is reserved. Keep your reference handy for pickup and follow the instructions from the rental team.",
  },
  declined: {
    title: "Declined", icon: CalendarX,
    message: "The team couldn’t accept this request. You can try a different car or change your dates.",
  },
  cancelled: {
    title: "Cancelled", icon: CalendarX,
    message: "This reservation has been cancelled. You can submit a new request if you still need a car.",
  },
};

type Status = keyof typeof statusInfo;
const referencePattern = /^GM-[A-F0-9]{12}$/;
const inputClass = "mt-2 block h-12 w-full rounded-xl border border-[var(--line)] bg-white px-4 text-base font-semibold placeholder:font-medium placeholder:text-[#728078]";

export function StatusForm() {
  const referenceInput = useRef<HTMLInputElement>(null);
  const phoneInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState<Status | null>(null);
  const result = status && statusInfo[status];

  useEffect(() => {
    const input = referenceInput.current;
    if (!input || input.value) return;
    try {
      const recent = sessionStorage.getItem("gm-last-request");
      if (recent && referencePattern.test(recent)) input.value = recent;
    } catch {
      // A private browsing session may only allow manual entry.
    }
  }, []);

  function clearResult() {
    setError("");
    setStatus(null);
  }

  async function checkStatus(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    clearResult();
    const reference = referenceInput.current?.value.trim().toUpperCase() ?? "";
    const phone = phoneInput.current?.value.trim() ?? "";
    if (!referencePattern.test(reference)) {
      referenceInput.current?.focus();
      return setError("Enter GM- followed by the 12 letters and numbers in your reference.");
    }
    if (!/^\+?[\d ()-]+$/.test(phone) || !/^\d{7,15}$/.test(phone.replace(/\D/g, ""))) {
      phoneInput.current?.focus();
      return setError("Enter a phone number with 7 to 15 digits.");
    }

    setBusy(true);
    try {
      const response = await fetch("/api/requests/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference, phone }),
      });
      const data = await response.json();
      if (!response.ok && typeof data?.error === "string") {
        setError(data.error);
      } else if (response.ok && data?.reference === reference && Object.hasOwn(statusInfo, data.status)) {
        setStatus(data.status);
      } else {
        setError("We couldn’t retrieve your status. Please try again later.");
      }
    } catch {
      setError("Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <form method="post" autoComplete="off" noValidate onSubmit={checkStatus} onChange={clearResult}
        className="mt-7 rounded-[20px] border border-[var(--line)] p-5 sm:p-7">
        <fieldset disabled={busy} className="grid min-w-0 gap-5 text-sm font-bold">
          <label>
            Request reference
            <input ref={referenceInput} className={inputClass + " uppercase"} type="text" required
              autoCapitalize="characters" spellCheck={false} placeholder="GM-12AB34CD56EF" maxLength={32} />
          </label>
          <label>
            Phone number
            <input ref={phoneInput} className={inputClass} type="tel" required
              placeholder="Your contact number" maxLength={32} />
          </label>
          <button type="submit" className="action lime w-full" disabled={busy}>
            <Search size={17} aria-hidden="true" />
            {busy ? "Checking…" : "Check status"}
          </button>
        </fieldset>
        {error && <p className="field-error" role="alert">{error}</p>}
      </form>
      <div role="status" aria-atomic="true">
        {result && (
          <div className="mt-5 rounded-[20px] bg-[var(--soft)] p-5 sm:p-7">
            <h2 className="flex items-center gap-2 text-xl font-extrabold tracking-tight">
              <result.icon size={21} aria-hidden="true" /> {result.title}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">{result.message}</p>
            {(status === "declined" || status === "cancelled") && (
              <Link className="text-link mt-4" href="/vehicles">Browse cars <ArrowRight size={16} /></Link>
            )}
          </div>
        )}
      </div>
    </>
  );
}
