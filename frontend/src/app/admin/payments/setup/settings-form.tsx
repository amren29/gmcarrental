"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { CheckCircle2, Landmark, QrCode, RefreshCw, ShieldCheck, Upload } from "lucide-react";

type Settings = {
  revision: number;
  bank: string;
  holder: string;
  account: string;
  qr: string | null;
};

type QRChange = "keep" | "remove" | { file: File; url: string };
const panel = "min-w-0 rounded-2xl border border-[#dce5df] bg-white p-5 sm:p-6";
const field = "mt-1.5 block h-11 w-full min-w-0 max-w-full rounded-xl border border-[#becdc6] bg-white px-3 text-base font-medium";
const clearButton = "min-h-10 text-xs font-bold text-red-800 underline underline-offset-4 hover:text-red-950";
const emptyBank = { bank: "", holder: "", account: "" };
const uncertain = "We couldn’t verify the save. Refresh the details before making another change.";

function isSettings(value: unknown): value is Settings {
  if (!value || typeof value !== "object") return false;
  const data = value as Partial<Settings>;
  return Number.isSafeInteger(data.revision) && typeof data.bank === "string" &&
    typeof data.holder === "string" && typeof data.account === "string" &&
    (data.qr === null || (typeof data.qr === "string" && data.qr.startsWith("data:image/png;base64,")));
}

export function SettingsForm({ initial }: { initial: Settings }) {
  const [saved, setSaved] = useState(initial);
  const [bank, setBank] = useState({ bank: initial.bank, holder: initial.holder, account: initial.account });
  const [qr, setQR] = useState<QRChange>("keep");
  const [ready, setReady] = useState("");
  const [imageError, setImageError] = useState("");
  const [verified, setVerified] = useState(false);
  const [error, setError] = useState("");
  const [phase, setPhase] = useState<"idle" | "saving" | "saved" | "stale">("idle");
  const password = useRef<HTMLInputElement>(null);
  const inFlight = useRef(false);
  const preview = qr === "keep" ? saved.qr : qr === "remove" ? null : qr.url;
  const number = bank.account.replace(/[\s-]/g, "");
  const hasBank = !!(bank.bank.trim() || bank.holder.trim() || bank.account.trim());
  const validBank = !hasBank || !!(bank.bank.trim() && bank.holder.trim() && /^\d{6,24}$/.test(number));
  const clearing = !hasBank && !preview && !!(saved.bank || saved.qr);
  const locked = phase === "saving" || phase === "stale";
  const canVerify = validBank && !imageError && (preview ? ready === preview : hasBank || clearing);

  useEffect(() => () => {
    if (typeof qr !== "string") URL.revokeObjectURL(qr.url);
  }, [qr]);

  function changed() {
    setVerified(false);
    setError("");
    setPhase("idle");
  }

  function selectQR(value: QRChange) {
    changed();
    setImageError("");
    if (value !== qr) setReady("");
    setQR(value);
  }

  function upload(file: File) {
    changed();
    if (!["image/png", "image/jpeg"].includes(file.type) || !file.size || file.size > 3 * 1024 * 1024) {
      setImageError("Choose a PNG or JPEG image up to 3 MiB. The selected file was not applied.");
      return;
    }
    selectQR({ file, url: URL.createObjectURL(file) });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || locked || !verified || !canVerify || !password.current?.value) return;
    const body = new FormData();
    body.set("revision", String(saved.revision));
    body.set("bank", bank.bank.trim());
    body.set("holder", bank.holder.trim());
    body.set("account", number);
    body.set("password", password.current.value);
    body.set("verified", "yes");
    body.set("qrAction", typeof qr === "string" ? qr : "replace");
    if (typeof qr !== "string") body.set("qr", qr.file);

    inFlight.current = true;
    setError("");
    setPhase("saving");
    try {
      const response = await fetch("/admin/payments/setup/save", {
        method: "POST", mode: "same-origin", body,
      });
      if (response.redirected) {
        setPhase("stale");
        setError("Your session expired. Refresh the details and sign in again.");
        return;
      }
      const data = await response.json();
      if (!response.ok) {
        setPhase(response.status === 401 || response.status === 409 || response.status >= 500 ? "stale" : "idle");
        setError(typeof data?.error === "string" ? data.error : "Couldn’t save the payment details.");
        return;
      }
      if (!isSettings(data?.settings)) throw new Error("Invalid response");
      const next: Settings = data.settings;
      setSaved(next);
      setBank({ bank: next.bank, holder: next.holder, account: next.account });
      setQR("keep");
      setPhase("saved");
    } catch {
      setPhase("stale");
      setError(uncertain);
    } finally {
      inFlight.current = false;
      if (password.current) password.current.value = "";
      setVerified(false);
    }
  }

  return (
    <form onSubmit={submit} method="post" autoComplete="off" aria-busy={phase === "saving"} className="min-w-0 text-sm text-[#102e26]">
      <fieldset disabled={locked} className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div className="grid min-w-0 gap-5">
          <section className={panel}>
            <div className="flex flex-wrap items-center justify-between gap-x-3">
              <h2 className="flex items-center gap-2 text-xl font-extrabold tracking-tight"><Landmark size={19} aria-hidden="true" /> Bank transfer</h2>
              <button type="button" className={clearButton} disabled={!hasBank}
                onClick={() => { changed(); setBank(emptyBank); }}>Clear bank details</button>
            </div>
            <p className="mt-1 leading-relaxed text-[#52695f]">Complete all three fields or leave them blank for QR only.</p>
            <div className="mt-4 grid min-w-0 gap-4 font-bold">
              <label>Bank name
                <input className={field} maxLength={60} required={hasBank} value={bank.bank}
                  onChange={e => { changed(); setBank({ ...bank, bank: e.target.value }); }} />
              </label>
              <label>Account holder
                <input className={field} maxLength={100} required={hasBank} value={bank.holder}
                  onChange={e => { changed(); setBank({ ...bank, holder: e.target.value }); }} />
              </label>
              <label>Account number
                <input type="text" inputMode="numeric" required={hasBank} className={field + " tabular-nums"}
                  value={bank.account} aria-describedby="account-help"
                  onChange={e => { changed(); setBank({ ...bank, account: e.target.value }); }} />
              </label>
            </div>
            <p id="account-help" className="mt-2 text-xs leading-5 text-[#52695f]">Use 6–24 digits. Spaces and hyphens are removed when saved.</p>
            {!validBank && <p className="mt-2 text-sm font-semibold text-amber-900">Enter a bank name, holder and valid account number, or clear all three.</p>}
          </section>

          <section className={panel}>
            <div className="flex flex-wrap items-center justify-between gap-x-3">
              <h2 className="flex items-center gap-2 text-xl font-extrabold tracking-tight"><QrCode size={20} aria-hidden="true" /> Merchant QR</h2>
              {preview && <button type="button" className={clearButton} onClick={() => selectQR("remove")}>Remove QR</button>}
            </div>
            <p className="mt-1 leading-relaxed text-[#52695f]">Use one clear, tested merchant QR screenshot. Include the whole code and its white border. PNG or JPEG, up to 3 MiB.</p>
            <label className="mt-4 flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[#95b1a4] bg-[#f4f7f5] px-3 font-bold hover:bg-[#edf4ef] focus-within:outline-2 focus-within:outline-[#41936d]">
              <Upload size={17} aria-hidden="true" /> {preview ? "Replace QR" : "Upload QR"}
              <input type="file" aria-label="Merchant QR" accept="image/png,image/jpeg" className="sr-only" onChange={event => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) upload(file);
              }} />
            </label>
            {typeof qr !== "string" && <p className="mt-2 text-xs text-[#52695f] wrap-anywhere">{qr.file.name}</p>}
            {imageError && <p role="alert" className="mt-3 font-semibold text-red-900">{imageError}</p>}
            {(qr !== "keep" || imageError) && (
              <button type="button" className="mt-1 min-h-10 font-bold underline" onClick={() => selectQR("keep")}>
                {saved.qr ? "Restore saved QR" : "Reset upload"}
              </button>
            )}
          </section>
        </div>

        <section className="min-w-0 rounded-2xl bg-[#102e26] p-5 text-white sm:p-6">
          <h2 className="text-xl font-extrabold tracking-tight">Recipient preview</h2>
          {hasBank && (
            <dl className="mt-4 grid gap-3 wrap-anywhere [&_dd]:mt-1 [&_dd]:text-base [&_dd]:font-bold [&_dt]:text-xs [&_dt]:text-[#c8d7d0]">
              <div><dt>Bank</dt><dd>{bank.bank.trim() || "—"}</dd></div>
              <div><dt>Recipient</dt><dd>{bank.holder.trim() || "—"}</dd></div>
              <div><dt>Account</dt><dd className="tabular-nums">{/^\d{6,24}$/.test(number) ? number : "—"}</dd></div>
            </dl>
          )}
          {preview && (
            <div className="mt-5 rounded-xl bg-white p-3">
              <Image key={preview} src={preview} unoptimized loading="eager" width={400} height={400} alt="Merchant QR preview"
                className="mx-auto block h-auto max-h-[420px] w-full object-contain"
                onLoad={() => setReady(preview)}
                onError={() => { setVerified(false); setImageError("This image couldn’t be displayed. Choose a different PNG or JPEG."); }} />
            </div>
          )}
          {!hasBank && !preview && <p className="mt-3 leading-relaxed text-[#c8d7d0]">No bank or QR details selected.</p>}
          <p className="mt-5 border-t border-white/20 pt-4 text-xs leading-5 text-[#d5e3dc]">
            Check the recipient and account digits. Scan the approved QR in your banking app and verify the merchant name before saving. No payment is needed.
          </p>
          <button type="button" className="mt-2 min-h-10 font-bold text-[#d3fa62] underline underline-offset-4" disabled={!hasBank && !preview && !imageError}
            onClick={() => { setBank(emptyBank); selectQR("remove"); }}>Clear all</button>
        </section>

        <section className={panel + " lg:col-span-2"}>
          <h2 className="flex items-center gap-2 text-xl font-extrabold tracking-tight"><ShieldCheck size={20} aria-hidden="true" /> Verify changes</h2>
          <p className="mt-2 text-[#52695f]">Use your staff password only. Never enter a banking password, PIN or card details.</p>
          {clearing && <p role="alert" className="mt-4 rounded-xl bg-amber-100 p-3 font-bold text-amber-950">Saving will remove all saved bank and QR details.</p>}
          <div className="mt-4 grid min-w-0 items-end gap-4 sm:grid-cols-2">
            <label className="min-w-0 font-bold">Staff password
              <input ref={password} type="password" required autoComplete="current-password" className={field} />
            </label>
            <label className="flex min-h-11 items-center gap-2.5 font-bold">
              <input type="checkbox" required checked={verified} disabled={!canVerify}
                onChange={event => setVerified(event.target.checked)} className="size-5 shrink-0 accent-[#102e26]" />
              I verified these payment details
            </label>
          </div>
          <button type="submit" disabled={!canVerify || !verified || locked}
            className="mt-5 flex min-h-12 w-full items-center justify-center rounded-xl bg-[#d3fa62] px-5 font-extrabold hover:bg-[#c4ed48] sm:w-auto">
            {phase === "saving" ? "Saving…" : "Save payment details"}
          </button>
        </section>
      </fieldset>
      {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-4 font-semibold text-red-900">{error}</p>}
      {phase === "stale" && (
        <button type="button" onClick={() => window.location.reload()}
          className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#becdc6] bg-white px-4 font-bold">
          <RefreshCw size={16} aria-hidden="true" /> Refresh details
        </button>
      )}
      {phase === "saved" && <p role="status" className="mt-4 flex items-center gap-2 rounded-xl bg-emerald-50 p-4 font-bold text-emerald-900">
        <CheckCircle2 size={17} aria-hidden="true" /> Payment details saved.
      </p>}
    </form>
  );
}
