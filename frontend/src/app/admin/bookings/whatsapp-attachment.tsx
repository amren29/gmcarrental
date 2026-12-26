import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Copy, Download, FileText, MessageCircle, QrCode, Send, Share2 } from "lucide-react";
import { paymentRequestPath, transferText, type MessageKind, type MessageOptions } from "@/lib/payment-request";
import { parseSen } from "@/lib/payments";

const primary = "inline-flex w-full min-h-11 items-center justify-center gap-2 rounded-xl bg-[#102e26] px-3 py-2 font-extrabold text-white disabled:cursor-not-allowed disabled:opacity-50";
const link = "inline-flex min-h-10 items-center gap-1 font-bold hover:underline";
const secondary = "inline-flex w-full min-h-11 items-center justify-center gap-2 rounded-xl border border-[#bfd2c8] px-3 py-2 font-bold hover:bg-[#edf4ef] disabled:cursor-not-allowed disabled:opacity-50";
const uncertain = "Couldn’t confirm sending. Check the chat before trying again.";

async function post(action: "prepare" | "qr" | "send", body: object, signal?: AbortSignal) {
  const response = await fetch("/admin/bookings/whatsapp/" + action, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    mode: "same-origin", cache: "no-store", signal, redirect: "error",
  });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(data?.error || (action === "send" ? uncertain : "Couldn’t prepare the file. Try again."));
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
  media?: "qr" | "pdf";
  amount: string;
  disabled: boolean;
  onBusy: (busy: boolean) => void;
};
type Prepared = { file: File; url: string; shareable: boolean; expires: number };

async function makeFile(reference: string, kind: MessageKind, amount: string, version: string, qr: boolean, signal: AbortSignal) {
  const response = await post(qr ? "qr" : "prepare", { reference, kind, amount, version }, signal);
  const blob = await response.blob();
  const signature = new Uint8Array(await blob.slice(0, 8).arrayBuffer());
  const valid = qr
    ? blob.type === "image/png" && [137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => signature[i] === v)
    : blob.type === "application/pdf" && await blob.slice(0, 5).text() === "%PDF-";
  if (!valid) {
    throw new Error("Couldn’t read the file. Reopen WhatsApp and try again.");
  }
  signal.throwIfAborted();
  const file = new File([blob], reference + (qr ? "-payment.png" : "-" + kind + ".pdf"), { type: blob.type });
  return { file, url: URL.createObjectURL(file), shareable: supportsFile(file), expires: Date.now() + 120_000 };
}

export function Attachment({ options, kind, amount, media = "pdf", disabled, onBusy }: Props) {
  const { booking, number, modes, version } = options;
  const reference = booking.reference;
  const qr = media === "qr";
  const label = qr ? "QR image" : "PDF";
  const mode = modes[qr ? "qr" : kind];
  const direct = number && (mode === "template" || mode === "session");
  const session = mode === "session";
  const [ready, setReady] = useState<Prepared>();
  const [preparing, setPreparing] = useState(qr || kind !== "request");
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const copying = useRef(false);
  const canCopy = qr && typeof ClipboardItem !== "undefined" && typeof navigator.clipboard?.write === "function";
  const chat = qr && number ? paymentRequestPath(options, amount, "qr") : null;
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [consent, setConsent] = useState(false);
  const [recent, setRecent] = useState(false);
  const [result, setResult] = useState<"accepted" | "check" | null>(null);
  const sending = useRef(false);
  const body = { reference, kind, version, amount };
  const text = kind === "request" && ready ? transferText(options, parseSen(amount) ?? 0, qr ? "qr" : "text") : null;

  // Wait for typing to pause. Changing the amount or document unmounts this component.
  useEffect(() => {
    if (!preparing) return;
    const control = new AbortController();
    const timer = window.setTimeout(() => {
      makeFile(reference, kind, amount, version, qr, control.signal).then(file => {
        if (control.signal.aborted) URL.revokeObjectURL(file.url);
        else setReady(file);
      }).catch(e => {
        if (!control.signal.aborted) setError(e instanceof Error ? e.message : "Couldn’t prepare the file.");
      }).finally(() => {
        if (!control.signal.aborted) setPreparing(false);
      });
    }, qr ? 300 : 0);
    return () => { clearTimeout(timer); control.abort(); };
  }, [preparing, reference, kind, amount, version, qr]);
  useEffect(() => {
    if (!ready) return;
    const timeout = setTimeout(() => {
      setReady(undefined);
      setConsent(false);
      setRecent(false);
      setCopyState("idle");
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
    if (!ready || disabled || busy) return;
    if (Date.now() >= ready.expires) return setReady(undefined);
    working(true);
    setError("");
    try {
      const files = [ready.file];
      const payload = text && navigator.canShare({ files, text }) ? { files, text } : { files };
      await navigator.share(payload);
    } catch (e) {
      if (!(e instanceof Error && e.name === "AbortError")) setError("Couldn’t open the share menu. Save the " + label + " and attach it in WhatsApp.");
    } finally {
      working(false);
    }
  }

  async function copyImage(button: HTMLButtonElement, openChat = false) {
    if (!ready || !canCopy || busy || disabled || copying.current) return;
    if (Date.now() >= ready.expires) return setReady(undefined);
    copying.current = true;
    working(true);
    setError("");
    setCopyState("idle");
    try {
      // Start the write inside the user gesture while this tab still has focus.
      await navigator.clipboard.write([new ClipboardItem({ "image/png": ready.file })]);
    } catch {
      setCopyState("failed");
      return;
    } finally {
      copying.current = false;
      working(false);
    }
    // A permission prompt can outlive the dialog or the image. Never open an old draft.
    if (!button.isConnected) return;
    if (Date.now() >= ready.expires) {
      setReady(undefined);
      setError("The image expired. Prepare a fresh QR before sending.");
      return;
    }
    setCopyState("copied");
    // Click-to-chat only accepts text. Same-tab navigation avoids popup blockers after await.
    if (openChat && chat) window.location.assign(chat);
  }

  async function send() {
    if (!ready || !direct || !consent || (session && !recent) || busy || disabled || result || sending.current) return;
    if (Date.now() >= ready.expires) return setReady(undefined);
    sending.current = true;
    working(true);
    setError("");
    try {
      const response = await post("send", { ...body, ...(qr ? { media } : {}), requestId: crypto.randomUUID(), consent, sessionConfirmed: recent });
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
        WhatsApp accepted the {label} for sending to +{number}. Delivery is unconfirmed.
      </p> : result === "check" ? null : !ready ?
        <button type="button" className={kind === "request" && options.transfer && number ? secondary : primary}
          disabled={disabled || preparing} onClick={() => { setError(""); setPreparing(true); }}>
          {qr ? <QrCode size={17} aria-hidden="true" /> : <FileText size={17} aria-hidden="true" />}
          {preparing ? (qr ? "Preparing QR image…" : "Preparing…") : "Prepare " + label}
        </button> : <>
          {qr ? <div className="grid gap-2 rounded-xl bg-[#edf6ef] p-3">
            <div className="flex items-center gap-3">
              <a href={ready.url} target="_blank" rel="noopener noreferrer" className="shrink-0">
                <Image unoptimized src={ready.url} alt="Payment QR preview" width={64} height={108}
                  className="h-24 w-16 rounded-md bg-white object-contain shadow-sm" />
              </a>
              <div>
                <p className="font-extrabold">Scan to pay</p>
                <p className="mt-1 text-xs leading-relaxed text-[#52695f]">The image shows the amount and booking reference. The customer enters them when paying.</p>
                <div className="flex flex-wrap gap-x-3 text-xs">
                  {canCopy &&
                    <button type="button" className={link} disabled={disabled} onClick={event => copyImage(event.currentTarget)}>
                      <Copy size={14} aria-hidden="true" /> Copy QR image
                    </button>}
                  <a className={link} href={ready.url} download={ready.file.name}>
                    <Download size={14} aria-hidden="true" /> Save image
                  </a>
                </div>
              </div>
            </div>
            {chat && canCopy && <>
              <button type="button" className={primary} disabled={disabled} onClick={event => copyImage(event.currentTarget, true)}>
                <MessageCircle size={17} aria-hidden="true" /> Request payment
              </button>
              <p className="text-xs leading-relaxed text-[#39594a]">
                Copies the QR and opens WhatsApp for <strong>+{number}</strong> with the booking details.
                {" "}<strong>Paste the image</strong> in the chat, then tap Send.
              </p>
            </>}
            {copyState === "copied" && <p role="status" className="text-xs font-bold">QR image copied. Paste it in the customer’s chat before sending.</p>}
            {copyState === "failed" && <p role="alert" className="rounded-lg bg-amber-50 p-2 text-xs text-amber-950">
              Couldn’t copy the QR. Save the image and attach it as a photo in WhatsApp.
            </p>}
            {chat && (!canCopy || copyState === "failed") && <>
              {!canCopy && <p className="text-xs text-[#52695f]">This browser can’t copy images. Save the QR and attach it to the customer’s chat.</p>}
              <a className={secondary} href={disabled ? undefined : chat} aria-disabled={disabled}
                target="_blank" rel="noopener noreferrer">Open customer chat</a>
            </>}
            {ready.shareable && <button type="button" className={chat ? secondary : primary} disabled={disabled} onClick={share}>
              <Share2 size={16} aria-hidden="true" /> Share QR via WhatsApp
            </button>}
            {ready.shareable && <p className="text-xs text-[#52695f]">Use the share menu to select a contact yourself.</p>}
          </div> : <div className="flex flex-wrap items-center justify-between gap-x-3 text-xs">
            <a className={link} href={ready.url} target="_blank" rel="noopener noreferrer">
              <FileText size={16} aria-hidden="true" /> Preview PDF
            </a>
            <a className={link} href={ready.url} download={ready.file.name}>
              <Download size={15} aria-hidden="true" /> Download PDF
            </a>
          </div>}
          {direct && <div className="grid gap-3 rounded-xl bg-[#f0f6f2] p-3">
            <label className="flex items-start gap-2">
              <input type="checkbox" checked={consent} disabled={disabled} className="mt-0.5 size-4 shrink-0"
                onChange={event => setConsent(event.target.checked)} />
              I verified +{number} and have the customer’s permission to send this {label}.
            </label>
            {session && <label className="flex items-start gap-2">
              <input type="checkbox" checked={recent} disabled={disabled} className="mt-0.5 size-4 shrink-0"
                onChange={event => setRecent(event.target.checked)} />
              They messaged this business on WhatsApp in the last 24 hours.
            </label>}
            <button type="button" disabled={disabled || !consent || (session && !recent)} className={primary} onClick={send}>
              <Send size={16} aria-hidden="true" /> {busy ? "Please wait…" : "Send " + label + " via WhatsApp"}
            </button>
            <p className="text-xs">Sends immediately through WhatsApp Business Platform. Messaging fees may apply.</p>
          </div>}
          {!qr && (ready.shareable ? <>
            <button type="button" className={primary} disabled={disabled} onClick={share}>
              <Share2 size={16} aria-hidden="true" /> Share PDF
            </button>
            <p className="text-xs text-[#52695f]">Choose WhatsApp and the customer in the share menu. The PDF goes with the message.</p>
          </> : !direct && <p className="text-xs leading-relaxed text-[#52695f]">
            This browser can’t share PDF files directly. Use a browser with file sharing, or download and attach the PDF in WhatsApp.
          </p>)}
          {!qr && !direct && number && <p className="text-xs leading-relaxed text-[#52695f]">
            Sending a PDF directly to this number needs a WhatsApp Business Platform connection.
          </p>}
        </>}
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-900">{error}</p>}
    </div>
  );
}
