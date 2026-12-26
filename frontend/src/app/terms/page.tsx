import Link from "next/link";

export const metadata = { title: "Rental terms" };

export default function TermsPage() {
  return (
    <article className="mx-auto max-w-4xl bg-white px-5 py-12 text-[#102e26] sm:px-8 sm:py-20">
      <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">Rental terms</h1>
      <div className="mt-9 max-w-2xl space-y-8 leading-relaxed text-[#4b6259]">
        <p className="rounded-2xl bg-[#f4f6f4] p-5 font-semibold text-[#102e26]">
          The cars, rates, pickup points and opening hours shown here are examples. Please wait for
          staff confirmation before making collection plans.
        </p>
        <section>
          <h2 className="mb-2 text-xl font-bold tracking-tight text-[#102e26]">Requests and confirmation</h2>
          <p>
            Sending a request gives you a reference. Your request stays pending while our team checks
            availability. A car is reserved only when the team confirms your request. You can{" "}
            <Link href="/request-status" className="font-bold underline underline-offset-4">check the status online</Link>
            {" "}and withdraw a pending request. For changes after confirmation, contact the team that arranged your rental.
          </p>
        </section>
        <section>
          <h2 className="mb-2 text-xl font-bold tracking-tight text-[#102e26]">Prices and payment</h2>
          <p>
            The estimate in Malaysian ringgit covers the car and selected extras. Each 24-hour period
            you start counts as a rental day. The deposit appears separately. We collect no payment
            online. Confirm the final price and payment arrangements with staff.
          </p>
        </section>
        <section>
          <h2 className="mb-2 text-xl font-bold tracking-tight text-[#102e26]">Pickup and return</h2>
          <p>
            Choose pickup and return points in Kota Kinabalu, Sabah. All times are local.
            Check the exact handover arrangements, required documents and any cancellation conditions
            with the team before collecting a car.
          </p>
        </section>
      </div>
    </article>
  );
}
