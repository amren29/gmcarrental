"use client";
import * as React from "react";
import { Plus, Minus } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const FAQS = [
  { category: "Booking", q: "How do I make a reservation?", a: "Simply search for available vehicles on our website, choose your preferred car, select your dates and pickup location, fill in your details, and complete payment. You'll receive an instant confirmation by email." },
  { category: "Booking", q: "Can I modify or cancel my booking?", a: "Yes! You can modify or cancel bookings through your dashboard. Free cancellation is available up to 48 hours before pickup for eligible vehicles. A cancellation fee may apply for last-minute cancellations." },
  { category: "Booking", q: "Is there a minimum rental period?", a: "Our minimum rental period is 1 day (24 hours). Extended rentals (7+ days, 30+ days) come with significant discounts." },
  { category: "Documents", q: "What documents do I need?", a: "You'll need: (1) Valid driving license, (2) IC or Passport, (3) Credit/debit card for deposit. International license holders also need their home country's license." },
  { category: "Documents", q: "Can I use an international driving license?", a: "Yes, we accept international driving licenses from most countries. The license must be valid and accompanied by your passport." },
  { category: "Payment", q: "What payment methods do you accept?", a: "We accept Visa, Mastercard, FPX Online Banking, DuitNow QR, ToyyibPay, and TNG eWallet. The deposit is collected separately at vehicle pickup." },
  { category: "Payment", q: "When is the deposit returned?", a: "The deposit is returned within 3-5 working days after the vehicle is returned in its original condition, subject to inspection." },
  { category: "Vehicles", q: "What's included in the rental?", a: "All rentals include: fully-maintained vehicle, roadside assistance, third-party liability insurance, and unlimited mileage (on eligible vehicles). Optional full insurance is available." },
  { category: "Vehicles", q: "What happens if the car breaks down?", a: "Call our 24/7 roadside assistance at +60 12-345 6789. We'll send help immediately. If the vehicle cannot be repaired quickly, we'll provide a replacement." },
];

const CATEGORIES = ["All", "Booking", "Documents", "Payment", "Vehicles"];

function FaqItem({ q, a }: { q: string; a: string }) {
  const [open, setOpen] = React.useState(false);
  return (
    <div className="border border-slate-100 rounded-2xl overflow-hidden bg-white">
      <button onClick={() => setOpen(!open)} className="w-full flex items-center justify-between gap-4 px-6 py-5 text-left hover:bg-slate-50 transition-colors">
        <span className="font-semibold text-slate-900">{q}</span>
        <span className="flex-shrink-0 w-7 h-7 rounded-full bg-slate-100 flex items-center justify-center">
          {open ? <Minus size={14} /> : <Plus size={14} />}
        </span>
      </button>
      {open && <div className="px-6 pb-5"><p className="text-slate-600 text-sm leading-relaxed">{a}</p></div>}
    </div>
  );
}

export default function FAQPage() {
  const [cat, setCat] = React.useState("All");
  const filtered = FAQS.filter((f) => cat === "All" || f.category === cat);

  return (
    <div className="pt-16 min-h-screen bg-slate-50">
      <div className="bg-gradient-to-r from-blue-600 to-blue-800 py-16">
        <div className="max-w-3xl mx-auto px-4 text-center">
          <h1 className="text-4xl font-black text-white mb-3">Frequently Asked Questions</h1>
          <p className="text-blue-100 text-lg">Everything you need to know about renting with GM Car Rental</p>
        </div>
      </div>
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12">
        <div className="flex gap-2 overflow-x-auto pb-1 mb-8">
          {CATEGORIES.map((c) => (
            <button key={c} onClick={() => setCat(c)}
              className={cn("flex-shrink-0 px-4 py-2 rounded-full text-sm font-medium transition-colors border",
                cat === c ? "bg-blue-600 text-white border-blue-600" : "bg-white text-slate-600 border-slate-200 hover:border-blue-300")}>
              {c}
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-3">
          {filtered.map(({ q, a }) => <FaqItem key={q} q={q} a={a} />)}
        </div>
        <div className="text-center mt-10">
          <p className="text-slate-500 mb-4">Can't find what you're looking for?</p>
          <Link href="/contact"><Button variant="primary">Contact Support</Button></Link>
        </div>
      </div>
    </div>
  );
}
