import Link from "next/link";

export const metadata = { title: "Rental terms" };

export default function TermsPage() {
  return (
    <article className="mx-auto max-w-4xl bg-white px-5 py-12 text-[#102e26] sm:px-8 sm:py-20">
      <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">Rental terms</h1>
      <div className="mt-9 max-w-2xl space-y-8 leading-relaxed text-[#4b6259]">
        <p className="rounded-2xl bg-[#f4f6f4] p-5 font-semibold text-[#102e26]">
          A request gives you a reference. Your car is reserved once our team confirms the booking.
          Please wait for confirmation before travelling to collect it.
        </p>
        <section>
          <h2 className="mb-2 text-xl font-bold tracking-tight text-[#102e26]">Booking and identification</h2>
          <p>
            Give us your destination, reason for travel, active phone number and email address. We’ll check
            availability and request your ID card and driving licence by WhatsApp or email before confirming.
            Keep documents and identification numbers out of the request form.
          </p>
        </section>
        <section>
          <h2 className="mb-2 text-xl font-bold tracking-tight text-[#102e26]">Rates and fees</h2>
          <ul className="list-disc space-y-3 pl-5">
            <li>
              <strong>Rental rate.</strong> Each 24-hour period you start counts as one rental day.
              For example, a 25-hour booking counts as two days. All prices are in Malaysian ringgit.
            </li>
            <li>
              <strong>Pickup and return.</strong> Your estimate includes any pickup fee at your starting point
              and any return fee at your chosen drop-off point. Each map pin within 5 km of Sandakan Airport
              is free. Beyond that straight-line radius, the flat fee applies once for each stop,
              even when pickup and drop-off use the same pin. Staff will confirm access to your meeting point.
              See the{" "}
              <Link href="/contact" className="font-bold underline underline-offset-4">location fees and hours</Link>.
              All times are in Malaysia time (UTC+8).
            </li>
            <li>
              <strong>Travel outside Sandakan.</strong> Book at least two rental days if your trip takes you
              outside Sandakan. We add RM50 for each rental day. For example, a three-day rental costs
              an extra RM150. Tell us if your destination changes.
            </li>
          </ul>
        </section>
        <section>
          <h2 className="mb-2 text-xl font-bold tracking-tight text-[#102e26]">Deposits and payment</h2>
          <p>
            Our team confirms the final price and sends payment instructions. Any booking deposit you pay
            reduces your rental balance. The refundable security deposit is separate from the rental price.
            Confirm the amount and return arrangements with staff before pickup.
          </p>
        </section>
        <section>
          <h2 className="mb-2 text-xl font-bold tracking-tight text-[#102e26]">Changes and cancellations</h2>
          <p>
            You can edit or cancel a pending request from{" "}
            <Link href="/request-status" className="font-bold underline underline-offset-4">My request</Link>{" "}
            with your reference and the phone number you provided. Before pickup, you can also request
            changes to a confirmed booking there. Your current booking and charges stay in place until staff
            approve the new trip. For a confirmed cancellation, contact{" "}
            <Link href="/contact#support" className="font-bold underline underline-offset-4">customer service</Link>{" "}
            more than 24 hours before pickup to discuss any refund.
          </p>
          <p className="mt-3 font-semibold text-[#102e26]">
            Within 24 hours of your scheduled pickup, we do not accept cancellations or issue refunds for confirmed bookings.
          </p>
        </section>
      </div>
    </article>
  );
}
