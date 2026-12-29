"use client";

import { validBookingPhone } from "@/lib/booking-phone";
import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowRight, Download, LockKeyhole, Pencil, RefreshCw, Search } from "lucide-react";
import type { TripOptions } from "@/lib/customer-trip";
import { TripEditor, isTripOptions } from "./trip-editor";
import {
  isCustomerRequest, isReceipt, lastReference, referencePattern, RequestDetails, type CustomerRequest, type Receipt,
} from "./request-details";

const inputClass = "mt-2 block h-12 w-full rounded-xl border border-[var(--line)] bg-white px-4 text-base font-semibold placeholder:font-medium placeholder:text-[#728078]";
type DocumentType = "invoice" | "receipt";
type Challenge = "details" | "cancel" | "edit";
type Action = "status" | Challenge | DocumentType;

function savePdf(file: Blob, name: string) {
  const url = URL.createObjectURL(file);
  const anchor = document.createElement("a");
  anchor.download = name;
  anchor.href = url;
  document.body.appendChild(anchor);
  try {
    anchor.click();
  } finally {
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}

export function StatusForm() {
  const referenceInput = useRef<HTMLInputElement>(null);
  const phoneInput = useRef<HTMLInputElement>(null);
  const resultBox = useRef<HTMLDivElement>(null);
  const controller = useRef<AbortController | null>(null);
  const [operation, setOperation] = useState<Action | null>(null);
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [editing, setEditing] = useState<TripOptions | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [result, setResult] = useState<Receipt | CustomerRequest | null>(null);
  // Never put a phone number in URLs or browser storage. Forget it on hide or reference change.
  const [verifiedPhone, setVerifiedPhone] = useState("");
  const busy = operation !== null;
  const details = isCustomerRequest(result) ? result : null;
  const documents = result && ["confirmed", "active", "returned"].includes(result.status);

  useEffect(() => {
    const input = referenceInput.current;
    if (input && !input.value) input.value = lastReference();
    return () => controller.current?.abort();
  }, []);

  useEffect(() => {
    if (result && !editing) resultBox.current?.scrollIntoView({ block: "nearest" });
  }, [result, editing]);

  useEffect(() => {
    if (challenge) phoneInput.current?.focus();
  }, [challenge]);

  function promptFor(next: typeof challenge) {
    setNotice("");
    setError("");
    setChallenge(next);
  }

  function reset(keepStatus = false) {
    promptFor(null);
    setEditing(null);
    setResult(keepStatus && result ? { reference: result.reference, status: result.status } : null);
    setVerifiedPhone("");
  }

  function submit(event: FormEvent<HTMLFormElement>, action: Action) {
    event.preventDefault();
    void load(action);
  }

  async function load(action: Action) {
    if (controller.current) return;
    const reference = referenceInput.current?.value.trim().toUpperCase() ?? "";
    if (!referencePattern.test(reference) || (action !== "status" && result?.reference !== reference)) {
      reset();
      referenceInput.current?.focus();
      return setError("Enter GM- followed by the 12 letters and numbers in your reference.");
    }
    const saved = result?.reference === reference ? verifiedPhone : "";
    const phone = saved || (action === "status" ? "" : phoneInput.current?.value.trim() ?? "");
    if (action !== "status" && !validBookingPhone(phone)) {
      phoneInput.current?.focus();
      return setError("Enter a phone number with 7 to 15 digits.");
    }
    if (action === "cancel" && (challenge !== "cancel" || result?.status !== "pending")) return;
    const pdf = action === "invoice" || action === "receipt";
    const route = pdf ? "document" : action === "cancel" ? "withdraw" : action === "edit" ? "edit" : "status";
    const request = new AbortController();
    controller.current = request;
    setOperation(action);
    setNotice("");
    setError("");
    if (action === "status") setChallenge(null);
    try {
      const response = await fetch("/api/requests/" + route, {
        method: "POST", signal: request.signal, cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference, ...(phone && { phone }), ...(pdf && { type: action }), ...(action === "edit" && { action: "open" }) }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        if (action === "status" || (response.status === 404 && saved)) reset();
        if (action === "edit" && response.status === 409) setChallenge(null);
        setError(typeof data?.error === "string" ? data.error : "We couldn’t complete this request. Please try again.");
        return;
      }
      if (pdf) {
        const file = await response.blob();
        if (file.type !== "application/pdf" || await file.slice(0, 5).text() !== "%PDF-") {
          return setError("We couldn’t prepare your PDF. Please try again.");
        }
        if (request.signal.aborted) return;
        savePdf(file, reference + "-" + action + ".pdf");
        setNotice(action === "receipt" ? "Receipt download started." : "Invoice download started.");
        return;
      }
      const data = await response.json();
      if (action === "edit") {
        if (!isTripOptions(data) || data.reference !== reference || data.status !== result?.status) {
          reset();
          return setError("Your booking changed. Check its status again before editing.");
        }
        setVerifiedPhone(phone);
        setChallenge(null);
        setEditing(data);
        return;
      }
      if (!isReceipt(data) || data.reference !== reference || (phone && !isCustomerRequest(data))) {
        reset();
        return setError("We couldn’t verify the latest status. Please check again.");
      }
      setResult(data);
      setVerifiedPhone(phone);
      setChallenge(null);
    } catch {
      if (request.signal.aborted) return;
      if (action === "status") reset();
      setError(action === "cancel" ? "We couldn’t verify the cancellation. Check the status again." : "Check your connection and try again.");
    } finally {
      controller.current = null;
      setOperation(null);
    }
  }

  return (
    <>
      <form method="post" hidden={!!editing} autoComplete="off" noValidate onSubmit={event => submit(event, "status")} onChange={() => reset()}
        className="no-print mt-7 rounded-[20px] border border-[var(--line)] p-5 sm:p-7">
        <fieldset disabled={busy || !!editing} className="grid min-w-0 gap-5 text-sm font-bold">
          <label>
            Request reference
            <input ref={referenceInput} className={inputClass + " uppercase"} type="text" required
              autoCapitalize="characters" spellCheck={false} placeholder="GM-12AB34CD56EF" maxLength={32} />
          </label>
          <button type="submit" className="action lime w-full">
            {result ? <RefreshCw size={17} aria-hidden="true" /> : <Search size={17} aria-hidden="true" />}
            {operation === "status" ? "Checking…" : result ? "Refresh status" : "Check status"}
          </button>
        </fieldset>
        {!result && error && <p className="field-error" role="alert">{error}</p>}
      </form>
      <div ref={resultBox}>
        {editing ? <TripEditor options={editing} phone={verifiedPhone} onClose={() => {
          setEditing(null);
          if (!details) setVerifiedPhone("");
        }} onSaved={updated => {
          setEditing(null);
          setResult(updated);
          setNotice(editing.status === "pending" ? "Trip updated. Your request is still pending."
            : "Change request sent. Your original booking stays confirmed until staff approve the changes.");
        }} /> : result && <RequestDetails key={result.reference} request={result} actions={
          <fieldset disabled={busy} className="mt-4 min-w-0 border-t border-[var(--line)] pt-4 text-sm">
            {challenge ? (
              <form autoComplete="off" noValidate method="post" onSubmit={event => submit(event, challenge)}>
                {challenge === "cancel" ? <>
                  <p className="font-extrabold">Cancel this request?</p>
                  <p className="mt-1">You’ll need a new request if you change your mind.</p>
                </> : challenge === "edit" ? <p>Enter the phone number you used for this booking to edit your trip.</p>
                  : <p>Enter the phone number you used for this booking to see your trip{documents && " and documents"}.</p>}
                {!verifiedPhone && <label className="mt-4 block font-bold">
                  Phone number
                  <input ref={phoneInput} className={inputClass} type="tel" required maxLength={32}
                    placeholder="Your contact number" onChange={() => setError("")} />
                </label>}
                <div className="mt-4 flex flex-wrap gap-3">
                  <button type="submit" className={challenge === "cancel" ? "action outline-btn text-[#a73326]" : "action dark"}>
                    {challenge === "cancel" ? busy ? "Cancelling…" : "Confirm cancellation" : busy ? "Checking…" : challenge === "edit" ? "Continue" : "Show trip"}
                  </button>
                  <button type="button" className="action outline-btn" onClick={() => promptFor(null)}>
                    {challenge === "cancel" ? "Keep request" : "Back"}
                  </button>
                </div>
              </form>
            ) : <>
              {!details && documents && <p className="mb-3 text-[var(--muted)]">
                Open your trip details to download the invoice. Your receipt will be ready once the team records a payment.
              </p>}
              {details && documents && <>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="action dark" onClick={() => load("invoice")}>
                    <Download size={16} aria-hidden="true" />{operation === "invoice" ? "Preparing…" : "Download invoice"}
                  </button>
                  {details.receiptAvailable && <button type="button" className="action lime" onClick={() => load("receipt")}>
                    <Download size={16} aria-hidden="true" />{operation === "receipt" ? "Preparing…" : "Download receipt"}
                  </button>}
                </div>
                {!details.receiptAvailable && <p className="mt-2 text-[var(--muted)]">A receipt will appear here after the team records a payment. Refresh to check.</p>}
              </>}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                {(result.status === "pending" || result.status === "confirmed") && !details?.proposedTrip &&
                  <button type="button" className="action lime" onClick={() => verifiedPhone ? void load("edit") : promptFor("edit")}>
                    <Pencil size={15} aria-hidden="true" />{operation === "edit" ? "Opening…" : "Edit trip"}
                  </button>}
                {details ? <button type="button" className="text-link min-h-11" onClick={() => reset(true)}>Hide trip details</button>
                  : <button type="button" className="action dark" onClick={() => promptFor("details")}>
                    <LockKeyhole size={15} aria-hidden="true" />View trip details
                  </button>}
                {result.status === "pending" && <button type="button" className="min-h-11 font-bold text-[#a73326] underline underline-offset-4"
                  onClick={() => promptFor("cancel")}>Cancel request</button>}
                {["declined", "cancelled", "returned"].includes(result.status) &&
                  <Link className="text-link min-h-11" href="/vehicles">Browse cars <ArrowRight size={16} /></Link>}
              </div>
            </>}
            {error && <p className="field-error" role="alert">{error}</p>}
            {notice && <p className="mt-1" role="status">{notice}</p>}
          </fieldset>
        } />}
      </div>
    </>
  );
}
