import { useRef, useState, type FormEvent } from "react";
import { Check, CheckCircle2, RefreshCw, RotateCcw } from "lucide-react";
import {
  formatSen, parseSen, paymentKinds, paymentLimit, paymentMethods,
  type PaymentBooking, type PaymentDetailData, type PaymentKind, type PaymentMethod,
} from "@/lib/payments";
import { malaysiaToday } from "@/lib/rental";

type Props = {
  booking: PaymentBooking;
  version: string;
  notice: string;
  clearNotice: () => void;
  recorded: (detail: PaymentDetailData, message: string) => void;
};

const description: Record<PaymentKind, string> = {
  rental: "Payment towards the rental and any additional charges.",
  advance: "An advance payment that reduces the rental balance.",
  security: "Refundable money held separately from the rental.",
  refund: "Money repaid to the customer from rental payments.",
  release: "Refundable security money returned to the customer.",
};

const field = "mt-1.5 block h-11 w-full min-w-0 max-w-full rounded-xl border border-[#ced8e6] bg-white px-3 text-base font-medium disabled:bg-[#f5f7fc]";
const types = Object.keys(paymentKinds) as PaymentKind[];
const uncertain = "We couldn’t verify this entry. Retry the same entry or refresh the history before recording anything else.";

export function PaymentForm({ booking, version, notice, clearNotice, recorded }: Props) {
  const { reference, summary } = booking;
  const allowed = types.filter(kind => paymentLimit(summary, kind) > 0);
  const [kind, setKind] = useState<PaymentKind>(() => {
    if (summary.balance > 0) return "rental";
    if (summary.credit > 0) return "refund";
    if (summary.returnDue > 0) return "release";
    return allowed[0] ?? "rental";
  });
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("Cash");
  const [paidOn, setPaidOn] = useState(() => malaysiaToday());
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [phase, setPhase] = useState<"idle" | "saving" | "retry" | "stale">("idle");
  const inFlight = useRef(false);
  const pending = useRef<string | null>(null);
  const limit = paymentLimit(summary, kind);
  const outgoing = kind === "refund" || kind === "release";
  const sen = parseSen(amount);
  const exceeds = sen !== null && sen > limit;
  const suggested = kind === "refund" && summary.credit > 0 ? summary.credit :
    kind === "release" && summary.returnDue > 0 ? summary.returnDue : limit;

  function changed() {
    if (notice) clearNotice();
    if (error) setError("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || phase === "stale" || !allowed.includes(kind)) return;
    changed();
    if (sen === null) return setError("Enter a positive amount with up to two decimal places, such as 40.50.");
    if (exceeds) return setError("This entry cannot exceed " + formatSen(limit) + ".");
    if (!paidOn || paidOn > malaysiaToday()) return setError("Choose today or an earlier date in Sabah.");
    if (note.trim().length > 250) return setError("Keep the note to 250 characters or fewer.");

    inFlight.current = true;
    setPhase("saving");
    try {
      // Keep the exact payload and unique ID until the server confirms an outcome.
      pending.current ??= JSON.stringify({
        reference, version, requestId: crypto.randomUUID(), kind,
        amount: amount.trim(), method, paidOn, note: note.trim(),
      });
      const response = await fetch("/admin/payments/record", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: pending.current,
      });
      if (response.redirected || response.status === 401) {
        setPhase("stale");
        setError("Your session expired. Sign in again and check the payment history.");
        return;
      }
      const data = await response.json();
      if (response.ok && data?.detail?.booking?.reference === reference && Array.isArray(data.detail.entries)
        && typeof data.detail.version === "string" && data.detail.version !== version) {
        recorded(data.detail, outgoing ? "Refund recorded." : "Payment recorded.");
        return;
      }
      if (!response.ok && response.status >= 400 && response.status < 500) {
        pending.current = null;
        setPhase(response.status === 409 || response.status === 404 ? "stale" : "idle");
        setError(typeof data?.error === "string" ? data.error : "Couldn’t record the entry. Check the details and try again.");
        return;
      }
      setPhase("retry");
      setError(uncertain);
    } catch {
      setPhase("retry");
      setError(uncertain);
    } finally {
      inFlight.current = false;
    }
  }

  return (
    <section aria-labelledby="entry-heading" className="min-w-0 rounded-2xl border border-[#e4eaf2] bg-white p-5 text-sm sm:p-6">
      <h2 id="entry-heading" className="text-xl font-extrabold tracking-tight">Record a transaction</h2>
      {allowed.length === 0 ? (
        <p className="mt-3 text-[#60708a]">There is no outstanding balance or money to return for this booking.</p>
      ) : (
        <form onSubmit={submit} method="post" autoComplete="off">
          <p className="mt-1 leading-relaxed text-[#60708a]">Log money already received or returned. This form never moves funds.</p>
          <fieldset disabled={phase !== "idle"} className="mt-5 grid min-w-0 gap-4 font-bold">
            <div>
              <label>Payment type
                <select className={field} value={kind} aria-describedby="kind-description"
                  onChange={event => { changed(); setKind(event.target.value as PaymentKind); setAmount(""); }}>
                  {allowed.map(value => <option key={value} value={value}>{paymentKinds[value]}</option>)}
                </select>
              </label>
              <p id="kind-description" className="mt-2 text-xs leading-5 font-medium text-[#60708a]">{description[kind]}</p>
            </div>
            <div>
              <label>Amount (RM)
                <input type="text" inputMode="decimal" maxLength={15} required value={amount} className={field + " tabular-nums"}
                  aria-invalid={exceeds} aria-describedby="amount-limit" placeholder="0.00"
                  onChange={event => { changed(); setAmount(event.target.value); }} />
              </label>
              <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3 text-xs">
                <p id="amount-limit" className={exceeds ? "text-red-800" : "font-medium text-[#60708a]"}>Maximum {formatSen(limit)}</p>
                <button type="button" className="min-h-9 font-extrabold underline underline-offset-2"
                  onClick={() => { changed(); setAmount((suggested / 100).toFixed(2)); }}>
                  {suggested === limit ? "Use full amount" : "Use " + formatSen(suggested) + " due"}
                </button>
              </div>
            </div>
            <div className="grid min-w-0 gap-3 min-[480px]:grid-cols-2">
              <label className="min-w-0">Payment method
                <select className={field} value={method} onChange={event => { changed(); setMethod(event.target.value as PaymentMethod); }}>
                  {paymentMethods.map(value => <option key={value} value={value}>{value}</option>)}
                </select>
              </label>
              <label className="min-w-0">Payment date
                <input type="date" required value={paidOn} max={malaysiaToday()} className={field + " !px-2"}
                  onChange={event => { changed(); setPaidOn(event.target.value); }} />
              </label>
            </div>
            <div>
              <label>Note
                <input type="text" className={field}
                  aria-describedby="note-help" value={note} maxLength={250} placeholder="Optional receipt reference"
                  onChange={event => { changed(); setNote(event.target.value); }} />
              </label>
              <p id="note-help" className="mt-1.5 text-xs leading-5 font-medium text-[#60708a]">Never enter card details, PINs or banking passwords.</p>
            </div>
          </fieldset>
          {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 font-semibold text-red-900">{error}</p>}
          {phase !== "stale" && (
            <button type="submit" disabled={phase === "saving"} className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#465fe9] text-white px-4 font-extrabold hover:bg-[#354ccd]">
              {outgoing ? <RotateCcw size={17} aria-hidden="true" /> : <Check size={17} aria-hidden="true" />}
              {phase === "saving" ? "Recording…" : phase === "retry" ? "Retry same entry" : outgoing ? "Record refund" : "Record payment"}
            </button>
          )}
        </form>
      )}
      {(phase === "retry" || phase === "stale") && (
        <form action="/admin/payments" method="get" className="mt-3">
          <input type="hidden" name="reference" value={reference} />
          <button className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-[#ced8e6] font-bold hover:bg-[#f5f7fc]">
            <RefreshCw size={15} /> Refresh payments
          </button>
        </form>
      )}
      {notice && <p role="status" className="mt-4 flex items-center gap-2 rounded-xl bg-emerald-50 p-3 font-bold text-emerald-900">
        <CheckCircle2 size={17} />{notice}
      </p>}
    </section>
  );
}
