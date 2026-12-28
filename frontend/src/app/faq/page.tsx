import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { RentalFaq } from "@/components/layout/rental-faq";

export const metadata = { title: "Frequently asked questions" };

export default function FaqPage() {
  return (
    <div className="mx-auto max-w-4xl bg-white px-5 py-12 text-[#102e26] sm:px-8 sm:py-20">
      <h1 className="mb-9 text-4xl font-extrabold tracking-tight sm:text-5xl">Frequently asked questions</h1>
      <RentalFaq />
      <div className="mt-8 flex flex-wrap items-center gap-6">
        <Link href="/about" className="inline-flex items-center gap-3 rounded-full bg-[#d3fa62] px-6 py-3.5 text-sm font-bold hover:bg-[#c5ef50]">
          How it works <ArrowRight aria-hidden="true" size={17} />
        </Link>
        <Link href="/contact#support" className="text-sm font-bold underline underline-offset-4">Contact customer service</Link>
      </div>
    </div>
  );
}
