import { CalendarCheck } from "lucide-react";
import { StatusForm } from "./status-form";

export const metadata = { title: "Track my request" };

export default function RequestStatusPage() {
  return (
    <section className="wrap py-10 sm:py-16">
      <div className="mx-auto max-w-lg">
        <div className="mb-5 grid size-12 place-items-center rounded-2xl bg-[var(--lime)] print:hidden">
          <CalendarCheck size={25} aria-hidden="true" />
        </div>
        <h1 className="page-heading no-print">Track my request</h1>
        <p className="no-print mt-3 text-[15px] leading-relaxed text-[var(--muted)]">
          Check or withdraw your latest test request in this tab with the sample number. No car is reserved.
        </p>
        <StatusForm />
      </div>
    </section>
  );
}
