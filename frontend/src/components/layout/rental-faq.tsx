import Link from "next/link";
import { Plus } from "lucide-react";

const questions = [
  {
    question: "Where can I pick up my car?",
    answer: (
      <>
        See the <Link href="/locations" className="font-bold underline underline-offset-4">pickup points in Sandakan</Link>{" "}
        for addresses, opening hours and fees. For a hotel or another meeting point, use “Choose on map” in the search or on the request form. The first 5 km from the airport are free
        for custom pins. We’ll confirm access with you.
      </>
    ),
  },
  {
    question: "Can I return the car somewhere else?",
    answer: "Yes. Choose your drop-off location when you search or change it on the request form. You can also pin the drop-off on the request form. Pickup and return fees are calculated separately.",
  },
  {
    question: "Can I drive outside Sandakan?",
    answer: "Yes. Choose a minimum of two rental days and tell us your destination. We add RM50 per rental day for travel outside Sandakan. For a three-day rental, that’s RM150 extra.",
  },
  {
    question: "How do you count rental days?",
    answer: "Each 24-hour period you start counts as one rental day. Collecting the car at 10 am on Monday and returning it at 10 am on Tuesday counts as one day. Returning it at 11 am counts as two.",
  },
  {
    question: "Which documents do I need?",
    answer: "Our team will request your ID card and driving licence by WhatsApp or email before confirming the car. Keep these documents and their numbers out of the request form.",
  },
  {
    question: "What if I don’t use WhatsApp?",
    answer: "Provide a phone number where we can reach you and an email address you check. We can contact you by phone or email.",
  },
  {
    question: "When is my booking confirmed?",
    answer: (
      <>
        Your reference means we received your request. We reserve the car when our team confirms it.
        Use your reference to{" "}
        <Link href="/request-status" className="font-bold underline underline-offset-4">check your request status</Link>.
      </>
    ),
  },
  {
    question: "When do I pay a deposit?",
    answer: "You can request a car without paying online. Our team will confirm the amount and payment instructions. A booking deposit reduces your rental balance. The refundable security deposit is separate.",
  },
  {
    question: "How do I get an invoice or receipt?",
    answer: (
      <>
        Open <Link href="/request-status" className="font-bold underline underline-offset-4">My request</Link>{" "}
        and enter your reference. Use your booking phone number to access your invoice after confirmation
        or your receipt once staff record a payment.
      </>
    ),
  },
  {
    question: "Can I change or cancel a booking?",
    answer: (
      <>
        Open <Link href="/request-status" className="font-bold underline underline-offset-4">My request</Link>,
        enter your reference and choose Edit trip. Verify your phone number and review the new estimate.
        You can update or cancel pending requests. Changes to confirmed bookings need staff approval.
        For cancellation of a confirmed booking, contact our team. We cannot accept cancellations or issue refunds
        within 24 hours of pickup. See the{" "}
        <Link href="/terms" className="font-bold underline underline-offset-4">rental terms</Link>.
      </>
    ),
  },
];

export function RentalFaq() {
  return (
    <div className="divide-y divide-[#102e26]/15 border-y border-[#102e26]/15 text-[#102e26]">
      {questions.map(({ question, answer }) => (
        <details key={question} className="group">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-5 py-5 font-bold leading-snug sm:py-6 sm:text-lg [&::-webkit-details-marker]:hidden">
            {question}
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[#f4f6f4] group-open:bg-[#d3fa62]">
              <Plus aria-hidden="true" size={17} className="group-open:rotate-45" />
            </span>
          </summary>
          <p className="max-w-2xl pb-6 pr-4 leading-relaxed text-[#4b6259]">{answer}</p>
        </details>
      ))}
    </div>
  );
}
