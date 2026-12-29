import Link from "next/link";

export const metadata = { title: "Privacy" };

export default function PrivacyPage() {
  return (
    <article className="mx-auto max-w-4xl bg-white px-5 py-12 text-[#102e26] sm:px-8 sm:py-20">
      <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">Privacy</h1>
      <div className="mt-9 max-w-2xl space-y-8 leading-relaxed text-[#4b6259]">
        <section>
          <h2 className="mb-2 text-xl font-bold tracking-tight text-[#102e26]">Your rental request</h2>
          <p>
            We store your name, phone number, email, rental dates and times, pickup and return points,
            destination, reason for travel, chosen car, price estimate, agreement to the rental terms and any notes you provide.
            At pickup and return, staff can record the time, mileage, fuel level and condition of the car.
          </p>
        </section>
        <section>
          <h2 className="mb-2 text-xl font-bold tracking-tight text-[#102e26]">Contact enquiries</h2>
          <p>
            When you use the contact form, we store your name, phone number or email, message,
            enquiry reference and submission time. Our rental staff use these details to reply
            and track whether your enquiry has been resolved. For WhatsApp alerts to our team, we share only the
            enquiry reference with WhatsApp. Please keep banking and identity
            details out of your message.
          </p>
        </section>
        <section>
          <h2 className="mb-2 text-xl font-bold tracking-tight text-[#102e26]">Optional map pins</h2>
          <p>
            Choose a listed stop or add a pin. Opening the map loads the area you view from OpenStreetMap.
            “Use my location” requests your device location only when you tap it.
            When you submit a pinned stop, we store its coordinates and meeting point to calculate the
            fee and arrange pickup or return. Opening a Google Maps link shares the coordinates with Google.
          </p>
        </section>
        <section>
          <h2 className="mb-2 text-xl font-bold tracking-tight text-[#102e26]">How staff use your details</h2>
          <p>
            Staff review your trip, check the car’s availability and use your contact details to discuss
            arrangements. Our team will request your ID card and driving licence by WhatsApp or email
            during confirmation. Verify who you’re speaking to before sharing any documents.
          </p>
          <p className="mt-3">
            Anyone with your reference can{" "}
            <Link href="/request-status" className="font-bold underline underline-offset-4">check your request status</Link>.
            We also ask for the phone number you used to see full trip details, cancel a pending request
            or download an invoice or receipt. Keep both details private.
          </p>
        </section>
        <section>
          <h2 className="mb-2 text-xl font-bold tracking-tight text-[#102e26]">Payments and WhatsApp</h2>
          <p>
            Staff record payments and refunds against your booking, including the amounts, dates and methods.
            When you agree to receive documents on WhatsApp, we may share your phone number and booking or payment
            details with WhatsApp to send a confirmation, payment request, invoice or receipt.
            For direct sends we keep the booking reference, time, send status and any message ID.
          </p>
        </section>
        <section>
          <h2 className="mb-2 text-xl font-bold tracking-tight text-[#102e26]">Saved cars</h2>
          <p>
            When you tap the heart on a car, this browser stores the car’s ID. Tap the heart again to
            remove it. Clearing this site’s browser data also clears your saved list. This tab also remembers the most recent request reference to make it easier to check the status.
          </p>
        </section>
        <p className="rounded-2xl bg-[#f4f6f4] p-5 font-semibold text-[#102e26]">
          Keep your request reference private. Please leave card numbers, passwords and identity document
          details out of the notes.
        </p>
      </div>
    </article>
  );
}
