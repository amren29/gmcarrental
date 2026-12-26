"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowRight, RefreshCw, Search } from "lucide-react";
import {
  isCustomerRequest, lastReference, referencePattern, RequestDetails, type CustomerRequest,
} from "./request-details";
const inputClass = "mt-2 block h-12 w-full rounded-xl border border-[var(--line)] bg-white px-4 text-base font-semibold placeholder:font-medium placeholder:text-[#728078]";

export function StatusForm() {
  const referenceInput = useRef<HTMLInputElement>(null);
  const phoneInput = useRef<HTMLInputElement>(null);
  const [operation, setOperation] = useState<"status" | "withdraw" | null>(null);
  const busy = operation !== null;
  const [error, setError] = useState("");
  const [result, setResult] = useState<CustomerRequest | null>(null);
  const [confirming, setConfirming] = useState(false);
  const resultBox = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const input = referenceInput.current;
    if (input && !input.value) input.value = lastReference();
  }, []);

  useEffect(() => {
    if (result) resultBox.current?.scrollIntoView({ block: "nearest" });
  }, [result]);

  function clearResult() {
    setError("");
    setResult(null);
    setConfirming(false);
  }

  function checkStatus(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    load("status");
  }

  async function load(action: "status" | "withdraw") {
    if (busy) return;
    const reference = referenceInput.current?.value.trim().toUpperCase() ?? "";
    const phone = phoneInput.current?.value.trim() ?? "";
    if (action === "withdraw" && (!confirming || result?.status !== "pending" || result.reference !== reference)) {
      clearResult();
      return setError("Check the request status again before withdrawing.");
    }
    if (!referencePattern.test(reference)) {
      clearResult();
      referenceInput.current?.focus();
      return setError("Enter GM- followed by the 12 letters and numbers in your reference.");
    }
    if (!/^\+?[\d ()-]+$/.test(phone) || !/^\d{7,15}$/.test(phone.replace(/\D/g, ""))) {
      clearResult();
      phoneInput.current?.focus();
      return setError("Enter a phone number with 7 to 15 digits.");
    }

    setOperation(action);
    setError("");
    setConfirming(false);
    try {
      const response = await fetch("/api/requests/" + action, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference, phone }),
      });
      const data = await response.json();
      if (response.ok && isCustomerRequest(data) && data.reference === reference) {
        setResult(data);
      } else {
        setResult(null);
        setError(typeof data?.error === "string" ? data.error : "We couldn’t verify the latest status. Please check again.");
      }
    } catch {
      setResult(null);
      setError(action === "withdraw" ? "We couldn’t verify the withdrawal. Check the status again." : "Check your connection and try again.");
    } finally {
      setOperation(null);
    }
  }

  return (
    <>
      <form method="post" autoComplete="off" noValidate onSubmit={checkStatus} onChange={clearResult}
        className="no-print mt-7 rounded-[20px] border border-[var(--line)] p-5 sm:p-7">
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
            {result ? <RefreshCw size={17} aria-hidden="true" /> : <Search size={17} aria-hidden="true" />}
            {operation === "status" ? "Checking…" : result ? "Refresh status" : "Check status"}
          </button>
        </fieldset>
        {error && <p className="field-error" role="alert">{error}</p>}
      </form>
      <div ref={resultBox}>
        {result && <RequestDetails key={result.reference} request={result} actions={
          result.status === "pending" ? (
            <div className="mt-4 border-t border-[var(--line)] pt-4 text-sm">
              {confirming ? (
                <div role="group" aria-label="Confirm withdrawal">
                  <p className="font-bold">Withdraw this request for the {result.vehicleName}?</p>
                  <p className="mt-1">This closes your request. You’ll need a new one if you change your mind.</p>
                  <div className="mt-4 flex flex-wrap gap-3">
                    <button type="button" className="action dark" onClick={() => setConfirming(false)}>Keep request</button>
                    <button type="button" className="action outline-btn text-[#a73326]" onClick={() => load("withdraw")}>
                      Confirm withdrawal
                    </button>
                  </div>
                </div>
              ) : (
                <button type="button" className="min-h-9 font-bold text-[#a73326] underline underline-offset-4"
                  disabled={busy} onClick={() => setConfirming(true)}>
                  {operation === "withdraw" ? "Withdrawing…" : "Withdraw request"}
                </button>
              )}
            </div>
          ) : result.status === "declined" || result.status === "cancelled" || result.status === "returned" ? (
              <Link className="text-link mt-4" href="/vehicles">Browse cars <ArrowRight size={16} /></Link>
          ) : null
        } />}
      </div>
    </>
  );
}
