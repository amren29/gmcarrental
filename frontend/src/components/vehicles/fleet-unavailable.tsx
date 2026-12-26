import { CarFront } from "lucide-react";

export function FleetUnavailable() {
  return (
    <section className="wrap my-12 rounded-3xl bg-[var(--soft)] px-6 py-14 text-center">
      <CarFront size={36} className="mx-auto mb-4" aria-hidden="true" />
      <h1 className="page-heading">We can’t load our cars right now</h1>
      <p className="mt-3 text-[var(--muted)]">Please refresh this page in a moment to check the latest rates and availability.</p>
    </section>
  );
}
