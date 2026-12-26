import Link from "next/link";
import { ArrowRight } from "lucide-react";

export const metadata = { title: "How it works" };

const steps = [
  {
    title: "Plan your pickup",
    text: "Choose where to collect and return the car in Kota Kinabalu. Enter both dates and times in Malaysia time.",
  },
  {
    title: "Choose a car",
    text: "Compare seats, luggage space and prices. Add any extras you need and review the estimate before sending your request.",
  },
  {
    title: "Send your request",
    text: "Enter your name and phone number, then save your reference. Our team checks availability and confirms the final price and meeting point with you.",
  },
  {
    title: "Collect and return the car",
    text: "Meet the team at your confirmed pickup point. Check the car’s condition, mileage and fuel level together at pickup and again when you return it.",
  },
];

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-4xl bg-white px-5 py-12 text-[#102e26] sm:px-8 sm:py-20">
      <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">How it works</h1>
      <p className="mt-4 max-w-xl text-lg leading-relaxed text-[#4b6259]">
        Request a car for your Sabah trip without creating an account or paying online.
      </p>

      <ol className="mt-9 divide-y divide-[#102e26]/10 rounded-3xl bg-[#f4f6f4] px-5 sm:px-8">
        {steps.map(({ title, text }, index) => (
          <li key={title} className="flex gap-4 py-6 sm:gap-6 sm:py-8">
            <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-[#d3fa62] text-sm font-extrabold">
              {index + 1}
            </span>
            <div>
              <h2 className="text-xl font-bold tracking-tight">{title}</h2>
              <p className="mt-2 max-w-xl leading-relaxed text-[#4b6259]">{text}</p>
            </div>
          </li>
        ))}
      </ol>

      <p className="mt-6 text-sm leading-relaxed text-[#4b6259]">
        Cars, rates and pickup points are examples. Wait for staff confirmation before travelling to collect a car.
      </p>
      <div className="mt-7 flex flex-wrap items-center gap-x-7 gap-y-4 text-sm font-bold">
        <Link href="/vehicles" className="inline-flex items-center gap-3 rounded-full bg-[#d3fa62] px-6 py-3.5 hover:bg-[#c5ef50]">
          Browse cars <ArrowRight aria-hidden="true" size={17} />
        </Link>
        <Link href="/contact" className="underline underline-offset-4">View pickup locations</Link>
      </div>
    </div>
  );
}
