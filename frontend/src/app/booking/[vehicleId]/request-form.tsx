"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, CircleCheck, Clock3, Copy } from "lucide-react";
import { Summary } from "@/components/booking/summary";
import { ADD_ONS } from "@/lib/catalogue";
import { formatCurrency } from "@/lib/utils";
import { estimate, type Trip } from "@/lib/rental";
import { tripLines } from "@/lib/format-trip";
import type { Vehicle } from "@/types";

type Receipt = { reference: string; status: "pending" | "confirmed" | "declined" | "cancelled" };

function ReceiptView({ receipt, vehicle, trip, extras }: {
  receipt: Receipt; vehicle: Vehicle; trip: Trip; extras: string[];
}) {
  const [copyText, setCopyText] = useState("Copy reference");
  return (
    <section className="mx-auto max-w-xl py-6 sm:py-12">
      <CircleCheck size={52} className="mb-5" />
      <h1 className="page-heading">Request received</h1>
      <p className="mt-3 text-[#586760] leading-7">{receipt.status === "pending" ?
        "Your request is waiting for staff confirmation. We’ll contact you to confirm the price and pickup arrangements." :
        "Check your latest status below or use your reference to track this request."}</p>
      <div className="rounded-2xl bg-[#f3f6f2] mt-7 p-6 sm:p-8">
        <p className="inline-flex items-center gap-2 capitalize text-sm font-bold"><Clock3 size={16} />{receipt.status}</p>
        <p className="font-mono font-bold text-2xl sm:text-3xl my-2 select-all">{receipt.reference}</p>
        <button type="button" className="text-link" onClick={async () => {
          try { await navigator.clipboard.writeText(receipt.reference); setCopyText("Copied"); }
          catch { setCopyText("Select the reference above to copy it"); }
        }}><Copy size={15} /><span aria-live="polite">{copyText}</span></button>
        <h2 className="border-t border-[#d4ddd6] mt-6 pt-6 font-extrabold text-xl">{vehicle.brand} {vehicle.model}</h2>
        {tripLines(trip).map(stop => <div key={stop.label} className="stop">
          <p>{stop.label}</p><p>{stop.place}<br />{stop.date} · {stop.time}</p>
        </div>)}
        {extras.length > 0 && <p className="mt-4 text-sm">{ADD_ONS.filter(item => extras.includes(item.id)).map(item => item.name).join(", ")}</p>}
        <p className="mt-5 font-bold">Estimated total &nbsp; {formatCurrency(estimate(vehicle, trip, extras).total)}</p>
        <p className="sample-note">No payment has been taken.</p>
      </div>
      <p className="my-5 text-sm">Save your reference. You’ll need it and your phone number to check the status.</p>
      <Link className="action dark" href="/request-status">Track request <ArrowRight size={17} /></Link>
    </section>
  );
}

export function RequestForm({ vehicle, trip }: { vehicle: Vehicle; trip: Trip }) {
  const [extras, setExtras] = useState<string[]>([]);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const id = useRef("");
  const quote = estimate(vehicle, trip, extras);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    const name = String(data.get("name")).trim();
    const phone = String(data.get("phone")).trim();
    if (name.length < 2) return setError("Enter your full name.");
    if (!/^\+?[\d ()-]+$/.test(phone) || !/^\d{7,15}$/.test(phone.replace(/\D/g, ""))) {
      return setError("Enter a phone number with 7 to 15 digits.");
    }
    setPending(true);
    setError("");
    try {
      // Reuse this key on a retry if the response is lost after the server saves a request.
      id.current ||= crypto.randomUUID();
      const response = await fetch("/api/requests", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestId: id.current, vehicleId: vehicle.id, trip, addOnIds: extras, name, phone,
          email: String(data.get("email")).trim(), notes: String(data.get("notes")).trim(),
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        setError(result.error || "Unable to send your request. Please try again.");
        return;
      }
      if (!result.reference || !result.status) throw new Error("No receipt");
      try { sessionStorage.setItem("gm-last-request", result.reference); } catch { /* Reference is also shown below. */ }
      setReceipt(result);
      window.scrollTo({ top: 0, behavior: "instant" });
    } catch {
      setError("We couldn’t verify your submission. Check your connection and try again with the same details.");
    } finally {
      setPending(false);
    }
  }

  if (receipt) return <ReceiptView receipt={receipt} vehicle={vehicle} trip={trip} extras={extras} />;

  return (
    <form method="post" onSubmit={submit} className="detail-grid request-form">
      <div>
        <h1 className="page-heading">Request a car</h1>
        <p className="mt-3 text-[#586760]">Send your trip details for staff confirmation. No card or ID is needed.</p>
        <fieldset className="request-fields" disabled={pending}>
          <legend>Contact details</legend>
          <label>Full name<input name="name" required minLength={2} maxLength={100} autoComplete="name" /></label>
          <label>Phone number<input type="tel" name="phone" required maxLength={32} autoComplete="tel" /></label>
          <label className="sm:col-span-2">Email (optional)<input type="email" name="email" maxLength={254} autoComplete="email" /></label>
        </fieldset>
        <fieldset className="request-fields" disabled={pending}>
          <legend>Extras <span>(optional)</span></legend>
          {ADD_ONS.map(item => <label key={item.id} className="extra">
            <input type="checkbox" className="check-input" aria-label={item.name} checked={extras.includes(item.id)}
              onChange={event => setExtras(event.target.checked ? [...extras, item.id] : extras.filter(id => id !== item.id))} />
            <span>{item.name}<small>{formatCurrency(item.pricePerDay)} / day</small></span>
          </label>)}
          <label className="sm:col-span-2">Notes (optional)
            <textarea name="notes" rows={3} maxLength={1000} placeholder="Flight number, meeting point or special requests" />
          </label>
        </fieldset>
      </div>
      <div className="review-side">
        <Summary vehicle={vehicle} trip={trip} extras={extras} />
        <div className="mt-5 text-sm leading-6 text-[#586760]">
          We’ll use your contact details to follow up on the request. Read the{" "}
          <Link href="/privacy" target="_blank" className="underline">privacy notice</Link> and{" "}
          <Link href="/terms" target="_blank" className="underline">rental terms</Link>.
        </div>
        {error && <p role="alert" className="field-error">{error}</p>}
        <button className="action lime search-cta w-full mt-5" type="submit" disabled={pending}>
          {pending ? "Sending…" : "Send request"} <ArrowRight size={18} />
        </button>
        <span className="sr-only" aria-live="polite">Estimated total {formatCurrency(quote.total)}</span>
      </div>
    </form>
  );
}
