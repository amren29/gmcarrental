"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, CircleCheck } from "lucide-react";
import { Summary } from "@/components/booking/summary";
import { useRequestDraft } from "@/components/booking/request-draft";
import { ADD_ONS, LOCATIONS } from "@/lib/catalogue";
import { formatCurrency } from "@/lib/utils";
import { estimate, type Trip } from "@/lib/rental";
import { isReceipt, rememberReference, RequestDetails, type Receipt } from "@/app/request-status/request-details";
import type { Vehicle } from "@/types";

function ReceiptView({ receipt, vehicle, trip, extras }: {
  receipt: Receipt; vehicle: Vehicle; trip: Trip; extras: string[];
}) {
  return (
    <section className="mx-auto max-w-xl py-4 sm:py-8 print:py-0">
      <div className="no-print">
        <CircleCheck size={45} className="mb-4" aria-hidden="true" />
        <h1 className="page-heading">Request received</h1>
        <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">
          Save your reference. You’ll need it and the phone number you used to check your request.
        </p>
      </div>
      <RequestDetails request={{
        ...receipt,
        vehicleName: vehicle.brand + " " + vehicle.model,
        trip,
        pickupLocation: LOCATIONS.find(item => item.id === trip.pickup)!.name,
        returnLocation: LOCATIONS.find(item => item.id === trip.return)!.name,
        extras: ADD_ONS.filter(item => extras.includes(item.id)).map(item => item.name),
        quote: estimate(vehicle, trip, extras),
      }} actions={
        <Link className="action dark mt-4" href="/request-status" onClick={() => rememberReference(receipt.reference)}>
          Track request <ArrowRight size={17} aria-hidden="true" />
        </Link>
      } />
    </section>
  );
}

export function RequestForm({ vehicle, trip }: { vehicle: Vehicle; trip: Trip }) {
  const { initial, save, clear } = useRequestDraft();
  const form = useRef<HTMLFormElement>(null);
  const [extras, setExtras] = useState<string[]>(initial?.extras ?? []);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const id = useRef("");
  const quote = estimate(vehicle, trip, extras);

  function saveForEdit(event: { preventDefault: () => void }) {
    if (pending || !form.current) return event.preventDefault();
    const data = new FormData(form.current);
    save({
      name: String(data.get("name") ?? ""),
      phone: String(data.get("phone") ?? ""),
      email: String(data.get("email") ?? ""),
      notes: String(data.get("notes") ?? ""),
      extras,
    });
  }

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
      if (!isReceipt(result)) throw new Error("Invalid receipt");
      clear();
      rememberReference(result.reference);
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
    <form ref={form} method="post" onSubmit={submit} className="detail-grid request-form">
      <div>
        <h1 className="page-heading">Request a car</h1>
        <p className="mt-3 text-[#586760]">Send your trip details for staff confirmation. No card or ID is needed.</p>
        <fieldset className="request-fields" disabled={pending}>
          <legend>Contact details</legend>
          <label>Full name<input name="name" defaultValue={initial?.name} required minLength={2} maxLength={100} autoComplete="name" /></label>
          <label>Phone number<input type="tel" name="phone" defaultValue={initial?.phone} required maxLength={32} autoComplete="tel" /></label>
          <label className="sm:col-span-2">Email (optional)<input type="email" name="email" defaultValue={initial?.email} maxLength={254} autoComplete="email" /></label>
        </fieldset>
        <fieldset className="request-fields" disabled={pending}>
          <legend>Extras <span>(optional)</span></legend>
          {ADD_ONS.map(item => <label key={item.id} className="extra">
            <input type="checkbox" className="check-input" aria-label={item.name} checked={extras.includes(item.id)}
              onChange={event => setExtras(event.target.checked ? [...extras, item.id] : extras.filter(id => id !== item.id))} />
            <span>{item.name}<small>{formatCurrency(item.pricePerDay)} / day</small></span>
          </label>)}
          <label className="sm:col-span-2">Notes (optional)
            <textarea name="notes" defaultValue={initial?.notes} rows={3} maxLength={1000} placeholder="Flight number, meeting point or special requests" />
          </label>
        </fieldset>
      </div>
      <div className="review-side">
        <Summary vehicle={vehicle} trip={trip} extras={extras} onEdit={saveForEdit} />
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
