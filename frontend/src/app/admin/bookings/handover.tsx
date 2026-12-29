import { saveHandover } from "@/lib/server/actions";
import { formatSen, type PaymentSummary } from "@/lib/payments";
import type { StaffRequest } from "@/lib/server/requests";

export const localTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kuching", dateStyle: "medium", timeStyle: "short",
});

type BookingContext = {
  reference: string;
  staffVersion: string;
  referenceFilter: string;
  page: number;
  filter: string;
};

export function BookingFields({ context }: { context: BookingContext }) {
  return (
    <>
      <input type="hidden" name="reference" value={context.reference} />
      <input type="hidden" name="staffVersion" value={context.staffVersion} />
      <input type="hidden" name="referenceFilter" value={context.referenceFilter} />
      <input type="hidden" name="filter" value={context.filter} />
      <input type="hidden" name="page" value={context.page} />
    </>
  );
}

const km = (value: number) => value.toLocaleString("en-GB") + " km";

export function HandoverHistory({ item }: { item: StaffRequest }) {
  if (!item.pickup) return null;
  return (
    <div className="mt-4 rounded-xl border border-[#dce5df] p-4">
      <div className="grid gap-4 sm:grid-cols-2">
        {[item.pickup, item.dropoff].map((record, index) => record && (
          <section key={index}>
            <h3 className="font-bold">{index === 0 ? "Picked up" : "Returned"}</h3>
            <time dateTime={record.at} className="text-[#52695f]">{localTime.format(new Date(record.at))}</time>
            <p className="mt-1 tabular-nums">{km(record.odometer)} · {record.fuel}% fuel</p>
            {record.notes && <p className="mt-1 whitespace-pre-wrap text-[#52695f]">{record.notes}</p>}
            {record.override && (
              <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950 wrap-anywhere">
                <p className="font-bold">Payment override · Super Admin</p>
                <p>{record.override.name} (@{record.override.username}) · {localTime.format(new Date(record.at))}</p>
                <p className="my-2">{record.override.reason}</p>
                <p>Due at pick-up · Rental {formatSen(record.override.balance)} · Security {formatSen(record.override.depositDue)}</p>
              </div>
            )}
          </section>
        ))}
      </div>
      {item.dropoff && (
        <p className="mt-3 border-t border-[#dce5df] pt-3 font-semibold">
          Distance travelled · {km(item.dropoff.odometer - item.pickup.odometer)}
        </p>
      )}
    </div>
  );
}

function Outstanding({ payment }: { payment: PaymentSummary }) {
  return (
    <div className="text-sm font-semibold tabular-nums">
      {payment.balance > 0 && <p>Rental balance due · {formatSen(payment.balance)}</p>}
      {payment.depositDue > 0 && <p>Security deposit due · {formatSen(payment.depositDue)}</p>}
    </div>
  );
}

const field = "mt-1 block min-h-11 w-full rounded-xl border border-[#becdc6] bg-white px-3 py-2 text-base font-medium";

export function HandoverForm({ item, context, early, canOverride }: {
  canOverride: boolean;
  item: StaffRequest & { payment: PaymentSummary | null }; context: BookingContext; early: boolean;
}) {
  const pickup = item.status === "confirmed";
  const payment = item.payment;
  const unpaid = pickup && payment && (payment.balance > 0 || payment.depositDue > 0);
  const blocked = pickup && (!payment || (unpaid && !canOverride));
  return (
    <details className="group mt-4 rounded-xl bg-[#f4f7f5]">
      <summary className="cursor-pointer rounded-xl bg-[#d3fa62] px-4 py-3 font-bold hover:bg-[#c4ed48] group-open:rounded-b-none">
        {pickup ? "Check out" : "Check in"}
      </summary>
      {blocked ? (
        <div className="space-y-2 rounded-b-xl border border-amber-200 bg-amber-50 p-4 text-amber-950">
          <p className="font-extrabold">Pick-up blocked</p>
          {payment ? (
            <>
              <Outstanding payment={payment} />
              <p>Record the outstanding amounts in <strong>Manage payments</strong> before handing over the keys. Only the Super Admin can make an exception.</p>
            </>
          ) : <p>Payment details are unavailable. Refresh the booking before trying again.</p>}
        </div>
      ) : (
        <form action={saveHandover} className="space-y-4 p-4" aria-label={`Handover for ${item.reference}`}>
          <BookingFields context={context} />
          <input type="hidden" name="action" value={pickup ? "pickup" : "return"} />
          <p className="font-extrabold">{item.vehicleName} · Fleet ID {item.vehicleId.toUpperCase()}</p>
          {pickup && item.proposedTrip && (
            <p className="rounded-xl bg-amber-100 p-3 text-amber-950">
              The customer requested changes. Review them before pickup. Checking out now keeps the current booking and closes the change request.
            </p>
          )}
          {unpaid && canOverride && (
            <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-950">
              <p className="font-extrabold">Payment required before pick-up</p>
              <Outstanding payment={payment} />
              <p>Record the outstanding amounts in <strong>Manage payments</strong> or approve an exception below. An override leaves the balance unchanged.</p>
              <label className="flex items-start gap-2 font-bold">
                <input type="checkbox" name="overridePayment" value="yes" required className="size-5 shrink-0 accent-[#102e26]" />
                Override payment requirement
              </label>
              <label className="block font-semibold">
                Override reason
                <input className={field} name="overrideReason" minLength={3} maxLength={300}
                  placeholder="Why are you releasing the car?" required />
              </label>
              <p className="text-xs">Your name, reason and the amounts due will appear in the staff handover history.</p>
            </div>
          )}
          {pickup && early && (
            <div className="rounded-xl bg-amber-100 p-3 text-amber-950">
              <p>This handover is before the scheduled pick-up time. Recording it marks the car as out now.</p>
              <label className="mt-3 flex items-start gap-2 font-bold">
                <input type="checkbox" name="early" value="yes" required className="size-5 shrink-0 accent-[#102e26]" />
                I confirm this early pick-up
              </label>
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="min-w-0 font-semibold">
              Odometer (km)
              <input className={field} type="number" name="odometer" inputMode="numeric"
                min={item.pickup?.odometer ?? 0} max={9999999} step={1} required />
            </label>
            <label className="min-w-0 font-semibold">
              Fuel (%)
              <input className={field} type="number" name="fuel" inputMode="numeric" min={0} max={100} step={1} required />
            </label>
          </div>
          <label className="block font-semibold">
            Condition notes
            <textarea name="notes" maxLength={1000} rows={2} placeholder="Optional. Note any damage or missing items." className={field} />
          </label>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[#52695f]">The handover time is recorded when you save.</p>
            <button className="min-h-11 w-full rounded-xl bg-[#102e26] px-5 font-bold text-white hover:bg-[#244b40] sm:w-auto">
              {pickup ? "Record pick-up" : "Record return"}
            </button>
          </div>
        </form>
      )}
    </details>
  );
}
