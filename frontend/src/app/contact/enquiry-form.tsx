"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { ArrowRight, CircleCheck, Send } from "lucide-react";
import { validBookingPhone } from "@/lib/booking-phone";

const field = "mt-2 block w-full rounded-xl border border-[#cbd6ce] bg-white px-4 py-3 text-base font-medium placeholder:text-[#78877e]";
const title = "text-2xl font-extrabold tracking-[-.035em]";

export function EnquiryForm() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [reference, setReference] = useState("");
  const attempt = useRef("");
  const busy = useRef(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    const data = new FormData(event.currentTarget);
    const field = (key: string) => String(data.get(key) ?? "").trim();
    const name = field("name");
    const contact = field("contact");
    const message = field("message");
    if (name.length < 2) return setError("Enter your name.");
    if (!validBookingPhone(contact) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact)) {
      return setError("Enter a valid phone number or email address so we can reply.");
    }
    if (message.length < 5) return setError("Please write a message of at least 5 characters.");

    busy.current = true;
    setError("");
    setPending(true);
    try {
      // If the original response was lost, an unchanged retry returns the same reference.
      attempt.current ||= crypto.randomUUID();
      const response = await fetch("/api/enquiries", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId: attempt.current, name, contact, message }),
      });
      const result = await response.json();
      if (!response.ok && typeof result?.error === "string") {
        setError(result.error);
        return;
      }
      if (!response.ok || typeof result?.reference !== "string" || !/^EN-[A-F0-9]{12}$/.test(result.reference)) {
        throw new Error("Missing confirmation");
      }
      setReference(result.reference);
      attempt.current = "";
    } catch {
      setError("We couldn’t confirm delivery. Check your connection and try sending the same message again.");
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  if (reference) return (
    <div role="status" className="py-3">
      <span className="mb-5 grid size-12 place-items-center rounded-full bg-[var(--lime)]">
        <CircleCheck size={25} aria-hidden="true" />
      </span>
      <h2 className={title}>Message received</h2>
      <p className="mt-3 leading-relaxed text-[var(--muted)]">
        Our Sandakan team will reply using the contact details you provided. Keep this enquiry reference for follow-up.
      </p>
      <p className="mt-4 rounded-xl bg-white p-4 font-mono font-bold tracking-wide">{reference}</p>
      <button type="button" className="text-link mt-6" onClick={() => setReference("")}>
        Send another message <ArrowRight size={16} aria-hidden="true" />
      </button>
    </div>
  );

  return (
    <form method="post" aria-labelledby="enquiry-title" onSubmit={submit} onChange={() => {
      attempt.current = "";
      if (error) setError("");
    }}>
      <h2 id="enquiry-title" className={title}>Send a message</h2>
      <fieldset className="mt-5 grid min-w-0 gap-4 text-sm font-bold" disabled={pending}>
        <label>Your name
          <input name="name" required autoComplete="name" minLength={2} maxLength={80} className={field} />
        </label>
        <label>Phone number or email
          <input name="contact" required autoCapitalize="none" spellCheck={false} maxLength={254}
            placeholder="How can we reach you?" className={field} />
        </label>
        <label>Message
          <textarea name="message" required minLength={5} maxLength={1500} rows={4} aria-describedby="enquiry-privacy"
            placeholder="What would you like to ask?" className={field + " min-h-28 resize-y"} />
        </label>
        <p id="enquiry-privacy" className="text-xs leading-relaxed font-medium text-[var(--muted)]">
          Leave out identity documents and banking details.{" "}
          <Link className="font-bold underline underline-offset-2" href="/privacy" target="_blank" rel="noopener">Privacy notice</Link>
        </p>
        {error && <p className="text-sm text-[#a73326]" role="alert">{error}</p>}
        <button type="submit" className="action lime min-h-12 w-full">
          {pending ? "Sending…" : "Send message"} <Send size={17} aria-hidden="true" />
        </button>
      </fieldset>
    </form>
  );
}
