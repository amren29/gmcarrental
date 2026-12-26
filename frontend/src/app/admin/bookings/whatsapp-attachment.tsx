import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Download, FileText, Send, Share2 } from "lucide-react";
import { transferText, type MessageKind, type MessageOptions } from "@/lib/payment-request";
import { parseSen } from "@/lib/payments";

const primary = "inline-flex w-full min-h-11 items-center justify-center gap-2 rounded-xl bg-[#102e26] px-3 py-2 font-extrabold text-white disabled:cursor-not-allowed disabled:opacity-50";
const link = "inline-flex min-h-10 items-center gap-1 font-bold hover:underline";
const uncertain = "Couldn’t confirm sending. Check the chat before trying again.";

async function post(action: "prepare" | "send", body: object, signal?: AbortSignal) {
  const response = await fetch("/admin/bookings/whatsapp/" + action, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    mode: "same-origin", cache: "no-store", signal, redirect: "error",
  });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(data?.error || (action === "send" ? uncertain : "Couldn’t prepare the PDF. Try again."));
  }
  return response;
}

function supportsFile(file: File) {
  try {
    return typeof navigator.share === "function" && navigator.canShare?.({ files: [file] }) === true;
  } catch {
    return false;
  }
}

type Props = {
  options: MessageOptions;
  kind: MessageKind;
  amount: string;
  disabled: boolean;
  onBusy: (busy: boolean) => void;
};
type Prepared = { file: File; url: string; shareable: boolean; expires: number };

async function makeFile(reference: string, kind: MessageKind, amount: string, version: string, signal: AbortSignal) {
  const response = await post("prepare", { reference, kind, amount, version }, signal);
  const blob = await response.blob();
  if (blob.type !== "application/pdf" || await blob.slice(0, 5).text() !== "%PDF-") {
    throw new Error("Couldn’t read the PDF. Reopen WhatsApp and try again.");
  }
  signal.throwIfAborted();
  const file = new File([blob], reference + "-" + kind + ".pdf", { type: "application/pdf" });
  return { file, url: URL.createObjectURL(file), shareable: supportsFile(file), expires: Date.now() + 120_000 };
}

export function Attachment({ options, kind, amount, disabled, onBusy }: Props) {
  const { booking, number, modes, version } = options;
  const reference = booking.reference;
  const direct = number && modes[kind] !== "off";
  const session = modes[kind] === "session";
  const [ready, setReady] = useState<Prepared>();
  const [preparing, setPreparing] = useState(kind !== "request");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [consent, setConsent] = useState(false);
  const [recent, setRecent] = useState(false);
  const [result, setResult] = useState<"accepted" | "check" | null>(null);
  const sending = useRef(false);
  const body = { reference, kind, version, amount };
  const text = kind === "request" && ready ? transferText(options, parseSen(amount) ?? 0) : null;

  // Paid documents are staged in memory as soon as the staff member chooses one.
  // Switching the booking, amount or document unmounts this component.
  useEffect(() => {
    if (!preparing) return;
    const control = new AbortController();
    makeFile(reference, kind, amount, version, control.signal).then(file => {
      if (control.signal.aborted) URL.revokeObjectURL(file.url);
      else setReady(file);
    }).catch(e => {
      if (!control.signal.aborted) setError(e instanceof Error ? e.message : "Couldn’t prepare the PDF.");
    }).finally(() => {
      if (!control.signal.aborted) setPreparing(false);
    });
    return () => control.abort();
  }, [preparing, reference, kind, amount, version]);
  useEffect(() => {
    if (!ready) return;
    const timeout = setTimeout(() => {
      setReady(undefined);
      setConsent(false);
      setRecent(false);
    }, Math.max(0, ready.expires - Date.now()));
    return () => {
      clearTimeout(timeout);
      URL.revokeObjectURL(ready.url);
    };
  }, [ready]);

  function working(value: boolean) {
    setBusy(value);
    onBusy(value);
  }

  // File sharing requires a fresh user gesture. Do not perform a network request before navigator.share.
  async function share() {
    if (!ready || busy) return;
    if (Date.now() >= ready.expires) return setReady(undefined);
    working(true);
    setError("");
    try {
      const files = [ready.file];
      const payload = text && navigator.canShare({ files, text }) ? { files, text } : { files };
      await navigator.share(payload);
    } catch (e) {
      if (!(e instanceof Error && e.name === "AbortError")) setError("Couldn’t open the share menu. You can download the PDF instead.");
    } finally {
      working(false);
    }
  }

  async function send() {
    if (!ready || !direct || !consent || (session && !recent) || busy || result || sending.current) return;
    if (Date.now() >= ready.expires) return setReady(undefined);
    sending.current = true;
    working(true);
    setError("");
    try {
      const response = await post("send", { ...body, requestId: crypto.randomUUID(), consent, sessionConfirmed: recent });
      if ((await response.json())?.accepted !== true) throw new Error(uncertain);
      setResult("accepted");
    } catch (e) {
      setResult("check");
      setError(e instanceof Error && !(e instanceof TypeError) ? e.message : uncertain);
    } finally {
      working(false);
    }
  }

  return (
    <div className="grid gap-2">
      {result === "accepted" ? <p role="status" className="rounded-xl bg-[#edf7e8] p-3 font-bold">
        WhatsApp accepted the PDF for sending to +{number}. Delivery is unconfirmed.
      </p> : result === "check" ? null : !ready ?
        <button type="button" className={primary} disabled={disabled || preparing} onClick={() => { setError(""); setPreparing(true); }}>
          <FileText size={17} aria-hidden="true" /> {preparing ? "Preparing…" : "Prepare PDF"}
        </button> : <>
          <div className="flex flex-wrap items-center justify-between gap-x-3 text-xs">
            <a className={link} href={ready.url} target="_blank" rel="noopener noreferrer">
              <FileText size={16} aria-hidden="true" /> Preview PDF
            </a>
            <a className={link} href={ready.url} download={ready.file.name}>
              <Download size={15} aria-hidden="true" /> Download PDF
            </a>
          </div>
          {direct && <div className="grid gap-3 rounded-xl bg-[#f0f6f2] p-3">
            <label className="flex items-start gap-2">
              <input type="checkbox" checked={consent} disabled={busy} className="mt-0.5 size-4 shrink-0"
                onChange={event => setConsent(event.target.checked)} />
              I verified +{number} and have the customer’s permission to send this PDF.
            </label>
            {session && <label className="flex items-start gap-2">
              <input type="checkbox" checked={recent} disabled={busy} className="mt-0.5 size-4 shrink-0"
                onChange={event => setRecent(event.target.checked)} />
              They messaged this business on WhatsApp in the last 24 hours.
            </label>}
            <button type="button" disabled={busy || !consent || (session && !recent)} className={primary} onClick={send}>
              <Send size={16} aria-hidden="true" /> {busy ? "Please wait…" : "Send PDF via WhatsApp"}
            </button>
            <p className="text-xs">Sends immediately through WhatsApp Business Platform. Messaging fees may apply.</p>
          </div>}
          {ready.shareable ? <>
            <button type="button" className={primary} disabled={busy} onClick={share}>
              <Share2 size={16} aria-hidden="true" /> Share PDF
            </button>
            <p className="text-xs text-[#52695f]">Choose WhatsApp and the customer in the share menu. The PDF goes with the message.</p>
          </> : !direct && <p className="text-xs leading-relaxed text-[#52695f]">
            This browser can’t share PDF files directly. Use a browser with file sharing, or download and attach the PDF in WhatsApp.
          </p>}
          {!direct && number && <p className="text-xs leading-relaxed text-[#52695f]">
            Direct sending to this number needs a WhatsApp Business Platform connection.
          </p>}
          {text && number && <div className="border-t border-[#dce5df] pt-2">
            <a href={"https://wa.me/" + number + "?text=" + encodeURIComponent(text)} target="_blank" rel="noopener noreferrer" className={link}>
              Open payment request in WhatsApp <ArrowUpRight size={15} aria-hidden="true" />
            </a>
            <p className="text-xs text-[#52695f]">Text only with booking details, amount and bank account. The QR is in the PDF if provided.</p>
          </div>}
        </>}
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-900">{error}</p>}
    </div>
  );
}
