import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Download, FileText, LoaderCircle, ReceiptText } from "lucide-react";
import type { PaymentDetailData } from "@/lib/payments";

type DocumentType = "invoice" | "receipt";
type Result = { message: string; error?: boolean; stale?: boolean };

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

type Props = { type: DocumentType; reference: string; version: string; unavailable?: string; hint?: string };

function DocumentGroup({ type, reference, version, unavailable, hint }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const controller = useRef<AbortController | null>(null);
  const title = type === "invoice" ? "Invoice PDF" : "Payment receipt PDF";
  const Icon = type === "invoice" ? FileText : ReceiptText;
  const disabled = !!unavailable || busy || !!result?.stale;

  // Changing the booking or payment version cancels the previous download.
  useEffect(() => () => controller.current?.abort(), []);

  async function downloadPdf() {
    if (disabled || controller.current) return;
    const request = new AbortController();
    controller.current = request;
    setBusy(true);
    setResult(null);
    try {
      const query = new URLSearchParams({ reference, type, version });
      const response = await fetch("/admin/payments/pdf?" + query, { cache: "no-store", signal: request.signal });
      if (response.redirected || response.status === 401) {
        setResult({ error: true, message: "Your session expired. Sign in again to download this PDF." });
        return;
      }
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        setResult({
          error: true, stale: response.status === 409,
          message: typeof data?.error === "string" ? data.error : "Couldn’t download this PDF. Please try again.",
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
      download(blob, name);
      setResult({ message: "Download started." });
    } catch {
      if (!request.signal.aborted) setResult({ error: true, message: "Couldn’t download this PDF. Please try again." });
    } finally {
      controller.current = null;
      setBusy(false);
    }
  }

  return (
    <div role="group" aria-label={title} className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
        <div>
          <h3 className="inline-flex items-center gap-1.5 text-sm font-extrabold"><Icon size={16} aria-hidden="true" /> {title}</h3>
          {(unavailable || hint) && <p className="text-xs text-[#52695f]">{unavailable || hint}</p>}
        </div>
        <button type="button" disabled={disabled} aria-busy={busy} onClick={downloadPdf}
          className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border border-[#cedcd4] px-3 text-xs font-extrabold enabled:hover:bg-[#edf4ef] disabled:cursor-not-allowed disabled:opacity-60">
          {busy ? <LoaderCircle size={14} aria-hidden="true" className="animate-spin" /> : <Download size={14} aria-hidden="true" />}
          Download PDF
        </button>
      </div>
      {result && (
        <div className={`mt-2 rounded-xl px-3 py-2 text-xs leading-5 ${result.error ? "bg-amber-50 text-amber-950" : "bg-[#f4f7f5]"}`}>
          <p role={result.error ? "alert" : "status"}>{result.message}</p>
          {result.stale && <button type="button" onClick={() => router.refresh()} className="min-h-10 font-bold underline">Refresh payments</button>}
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
      <DocumentGroup type="invoice" reference={reference} version={version} hint={!entries.length ? "Customers can download this in Track request after verifying their phone. WhatsApp sharing unlocks after payment." : undefined}
        unavailable={invoice ? undefined : status === "cancelled" ? "Booking cancelled." : "Confirm the booking first."} />
      <div className="border-t border-[#e5ece7] pt-3 md:border-t-0 md:border-l md:pt-0 md:pl-4">
        <DocumentGroup type="receipt" reference={reference} version={version}
          unavailable={entries.length ? undefined : "Record a payment first."} />
      </div>
    </section>
  );
}
