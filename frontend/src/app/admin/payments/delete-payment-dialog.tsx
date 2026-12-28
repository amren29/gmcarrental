import { afterPaymentRemoval } from "@/lib/payments";
import { PaymentCorrectionDialog, type CorrectionProps } from "./payment-correction-dialog";

export function DeletePaymentDialog(props: CorrectionProps) {
  const { detail, entry } = props;
  const next = afterPaymentRemoval(detail.booking, entry);
  return (
    <PaymentCorrectionDialog {...props} change={{ action: "delete" }} next={next}>
      {!next && <p role="alert" className="mt-3 rounded-xl bg-amber-50 p-3 text-amber-950">
        {entry.kind === "security" ? "This deposit covers a recorded return. Check the deposit return first."
          : "This payment covers a recorded refund. Check the rental refund first."}
      </p>}
    </PaymentCorrectionDialog>
  );
}
