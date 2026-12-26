import Link from "next/link";
import { Plus } from "lucide-react";

const questions = [
  {
    question: "Where can I pick up my car?",
    answer: (
      <>
        Choose a <Link href="/contact" className="font-bold underline underline-offset-4">pickup location in Kota Kinabalu</Link>,
        including the airport (KKIA). The locations and hours shown are examples. Our team will confirm the meeting point with you.
      </>
    ),
  },
  {
    question: "Can I return the car somewhere else?",
    answer: "Yes, you can request a different return point. Choose both locations when you search to see which cars cover your route.",
  },
  {
    question: "How do you calculate the estimate?",
    answer: "Each 24-hour period you start counts as one rental day. For example, a 25-hour trip counts as two days. The estimate includes your selected extras and shows the deposit separately. Rates are examples until our team confirms the price.",
  },
  {
    question: "Do I need to pay online?",
    answer: "No. You can send a request without an account or card details. Discuss payment and any deposit with the team when they contact you.",
  },
  {
    question: "When is my car confirmed?",
    answer: (
      <>
        Your reference means we received your request. The car is reserved once our team confirms it.
        Use your reference and phone number to{" "}
        <Link href="/request-status" className="font-bold underline underline-offset-4">check your request status</Link>.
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
