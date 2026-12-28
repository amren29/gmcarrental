import { useState } from "react";
import { parseSen, paymentMethods, previewPaymentEdit, type PaymentMethod } from "@/lib/payments";
import { malaysiaToday } from "@/lib/rental";
import { PaymentCorrectionDialog, type CorrectionProps } from "./payment-correction-dialog";

const field = "mt-1.5 block h-11 w-full min-w-0 max-w-full rounded-xl border border-[#becdc6] bg-white px-3 text-base font-medium disabled:bg-[#f4f7f5]";

export function EditPaymentDialog(props: CorrectionProps) {
  const { entry, detail } = props;
  const [amount, setAmount] = useState((entry.amount / 100).toFixed(2));
  const [method, setMethod] = useState(entry.method);
  const [paidOn, setPaidOn] = useState(entry.paidOn);
  const sen = parseSen(amount);
  const preview = previewPaymentEdit(detail.booking, entry, sen);
  const unchanged = entry.amount === sen && entry.method === method && entry.paidOn === paidOn;
  const today = malaysiaToday();
  const dateError = !paidOn || paidOn > today ? "Choose today or an earlier date in Sabah." : "";

  return (
    <PaymentCorrectionDialog {...props} change={{ action: "edit", amount: amount.trim(), paidOn, method }}
      next={preview.summary ?? null} disabled={unchanged || !!dateError}>
      <div className="mt-4 grid min-w-0 gap-3 font-bold min-[460px]:grid-cols-2">
        <label className="min-w-0 min-[460px]:col-span-2">Amount (RM)
          <input type="text" className={field + " tabular-nums"} value={amount} inputMode="decimal" required
            maxLength={15} aria-invalid={!!preview.error} onChange={event => setAmount(event.target.value)} />
        </label>
        <label className="min-w-0">Payment date
          <input type="date" className={field + " !px-2"} value={paidOn} required max={today}
            aria-invalid={!!dateError} onChange={event => setPaidOn(event.target.value)} />
        </label>
        <label className="min-w-0">Payment method
          <select className={field} value={method} onChange={event => setMethod(event.target.value as PaymentMethod)}>
            {paymentMethods.map(value => <option key={value} value={value}>{value}</option>)}
          </select>
        </label>
      </div>
      {(preview.error || dateError) && <p role="alert" className="mt-3 text-sm font-semibold text-[#a33831]">
        {preview.error || dateError}
      </p>}
    </PaymentCorrectionDialog>
  );
}
