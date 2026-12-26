import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Download, FileText, LoaderCircle, ReceiptText, Share2 } from "lucide-react";
import type { PaymentDetailData } from "@/lib/payments";

type DocumentType = "invoice" | "receipt";
type Action = "download" | "prepare" | "share";
type Result =
  | { mode: "ready"; file: File; prepared: number; cancelled?: boolean }
  | { mode: "manual"; message: string }
  | { mode: "notice"; message: string }
  | { mode: "error"; message: string; stale?: boolean };

const action = "inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-extrabold disabled:cursor-not-allowed";

function filename(header: string | null, fallback: string) {
  const encoded = header?.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  const plain = header?.match(/filename\s*=\s*"?([^";]+)/i)?.[1];
  try {
    const value = (encoded ? decodeURIComponent(encoded) : plain)?.trim();
    return value && /^[\w .-]{1,160}\.pdf$/i.test(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.download = name;
  anchor.href = url;
  document.body.appendChild(anchor);
  try {
    anchor.click();
  } finally {
    anchor.remove();
    // Give the browser time to start reading the file before releasing the URL.
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}

function shareableFile(blob: Blob, name: string) {
  try {
    if (typeof navigator.share !== "function" || typeof navigator.canShare !== "function") return null;
    const file = new File([blob], name, { type: "application/pdf" });
    return navigator.canShare({ files: [file] }) ? file : null;
  } catch {
    return null;
  }
}

type Props = { type: DocumentType; reference: string; version: string; unavailable?: string };

function DocumentGroup({ type, reference, version, unavailable }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState<Action | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const controller = useRef<AbortController | null>(null);
  const title = type === "invoice" ? "Invoice PDF" : "Payment receipt PDF";
  const Icon = type === "invoice" ? FileText : ReceiptText;
  const chat = "/admin/bookings/whatsapp?" + new URLSearchParams({ reference, document: type });
  const disabled = !!unavailable || !!busy || (result?.mode === "error" && result.stale);

  // A fresh payment snapshot remounts these controls. Never complete an old
  // download or keep a previous booking's ready-to-share file in the new view.
  useEffect(() => () => controller.current?.abort(), []);

  async function prepare(action: "download" | "prepare") {
    if (disabled || controller.current) return;
    const request = new AbortController();
    controller.current = request;
    setBusy(action);
    setResult(null);
    try {
      const query = new URLSearchParams({ reference, type, version });
      const response = await fetch("/admin/payments/pdf?" + query, { cache: "no-store", signal: request.signal });
      if (response.redirected || response.status === 401) {
        setResult({ mode: "error", message: "Your session expired. Sign in again before preparing this PDF." });
        return;
      }
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        setResult({
          mode: "error", stale: response.status === 409,
          message: typeof data?.error === "string" ? data.error : "Couldn’t prepare this PDF. Please try again.",
        });
        return;
      }
      if (response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/pdf") {
        throw new Error("Unexpected document format");
      }
      const blob = await response.blob();
      if (await blob.slice(0, 5).text() !== "%PDF-") throw new Error("Invalid PDF");
      if (request.signal.aborted) return;
      const name = filename(response.headers.get("content-disposition"), reference + "-" + type + ".pdf");
      if (action === "download") {
        download(blob, name);
        setResult({ mode: "manual", message: "Download started." });
      } else {
        const file = shareableFile(blob, name);
        setResult(file
          ? { mode: "ready", file, prepared: Date.now() }
          : { mode: "manual", message: "This browser can’t share files directly. Choose Download PDF first." });
      }
    } catch {
      if (!request.signal.aborted) setResult({ mode: "error", message: "Couldn’t prepare this PDF. Please try again." });
    } finally {
      controller.current = null;
      setBusy(null);
    }
  }

  async function share() {
    if (busy || result?.mode !== "ready") return;
    if (Date.now() - result.prepared > 120_000) {
      setResult({ mode: "notice", message: "Choose Share again for a fresh copy." });
      return;
    }
    setBusy("share");
    try {
      // A separate tap keeps the browser's user activation. Only the PDF goes
      // to the device picker, never an authenticated staff link.
      await navigator.share({ files: [result.file] });
      setResult({ mode: "notice", message: "Share menu closed. Check the conversation to confirm delivery." });
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        setResult({ ...result, cancelled: true });
      } else {
        setResult({ mode: "manual", message: "Couldn’t open the share menu. Choose Download PDF first." });
      }
    } finally {
      setBusy(null);
    }
  }

  return (
    <div role="group" aria-label={title} className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
        <div>
          <h3 className="inline-flex items-center gap-1.5 text-sm font-extrabold"><Icon size={16} aria-hidden="true" /> {title}</h3>
          {unavailable && <p className="text-xs text-[#52695f]">{unavailable}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" className={action + " border border-[#cedcd4] enabled:hover:bg-[#edf4ef]"}
            disabled={disabled} onClick={() => prepare("download")}>
            {busy === "download" ? <LoaderCircle size={14} aria-hidden="true" className="animate-spin" /> : <Download size={14} aria-hidden="true" />}
            Download PDF
          </button>
          {result?.mode === "ready" ? (
            <button type="button" className={action + " bg-[#d3fa62] hover:bg-[#c4ed48]"} onClick={share} disabled={!!busy}>
              <Share2 size={14} aria-hidden="true" /> Share PDF
            </button>
          ) : (
            <button type="button" className={action + " bg-[#102e26] text-white enabled:hover:bg-[#244b40]"}
              disabled={disabled} onClick={() => prepare("prepare")}>
              {busy === "prepare" ? <LoaderCircle size={14} aria-hidden="true" className="animate-spin" /> : <Share2 size={14} aria-hidden="true" />}
              Share
            </button>
          )}
        </div>
      </div>
      {result && (
        <div className={`mt-2 rounded-xl px-3 py-2 text-xs leading-5 ${result.mode === "error" ? "bg-amber-50 text-amber-950" : "bg-[#f4f7f5]"}`}>
          {result.mode === "ready" ?
            <p role="status">{result.cancelled ? "Sharing cancelled. " : "PDF ready. "}Tap Share PDF, choose WhatsApp and check the contact before sending.</p>
          : result.mode === "manual" ? <>
            <p role="status">{result.message} Open the customer’s chat and attach the downloaded PDF before sending.</p>
            <a href={chat} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center gap-1 font-bold underline underline-offset-2">
              Open WhatsApp <ArrowUpRight size={14} aria-hidden="true" />
            </a>
          </> : result.mode === "error" ? <>
            <p role="alert">{result.message}</p>
            {result.stale && <button type="button" onClick={() => router.refresh()} className="min-h-10 font-bold underline">Refresh payments</button>}
          </> : <p role="status">{result.message}</p>}
        </div>
      )}
    </div>
  );
}

export function DocumentActions({ detail }: { detail: PaymentDetailData }) {
  const { booking: { reference, status }, entries, version } = detail;
  const invoice = status === "confirmed" || status === "active" || status === "returned";
  return (
    <section id="documents" aria-labelledby="documents-heading"
      className="mb-5 grid scroll-mt-4 items-start gap-3 rounded-2xl border border-[#dce5df] bg-white p-4 sm:gap-4 md:grid-cols-2 xl:grid-cols-[150px_1fr_1.1fr]">
      <h2 id="documents-heading" className="text-base font-extrabold leading-tight tracking-tight md:col-span-2 xl:col-span-1">
        Customer documents
      </h2>
      <DocumentGroup type="invoice" reference={reference} version={version}
        unavailable={invoice ? undefined : status === "cancelled" ? "Booking cancelled." : "Confirm the booking first."} />
      <div className="border-t border-[#e5ece7] pt-3 md:border-t-0 md:border-l md:pt-0 md:pl-4">
        <DocumentGroup type="receipt" reference={reference} version={version}
          unavailable={entries.length ? undefined : "Record a payment first."} />
      </div>
    </section>
  );
}
