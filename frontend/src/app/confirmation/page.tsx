"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { CheckCircle2, Download, Calendar, MapPin, Car, Mail, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/utils";

function ConfirmationContent() {
  const searchParams = useSearchParams();
  const ref = searchParams.get("ref") || "GM-ABC1234";
  const total = Number(searchParams.get("total") || "636");

  return (
    <div className="max-w-xl w-full mx-auto px-4 py-12">
      <div className="bg-white rounded-3xl border border-slate-100 shadow-xl p-8 text-center mb-6">
        <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-5">
          <CheckCircle2 size={40} className="text-green-500" />
        </div>
        <h1 className="text-2xl font-black text-slate-900 mb-2">Booking Confirmed!</h1>
        <p className="text-slate-500 mb-6">Check your email for full confirmation details.</p>
        <div className="bg-blue-50 rounded-2xl p-5 mb-6">
          <p className="text-sm text-blue-600 font-semibold mb-1">Booking Reference</p>
          <p className="text-3xl font-black text-blue-700 tracking-wider">{ref}</p>
        </div>
        <div className="flex flex-col gap-3 text-sm text-left mb-6">
          {[
            { icon: Car, label: "Vehicle", value: "Toyota Vios 2023" },
            { icon: Calendar, label: "Pickup", value: "15 Jan 2025 · 10:00 AM" },
            { icon: Calendar, label: "Return", value: "20 Jan 2025 · 10:00 AM" },
            { icon: MapPin, label: "Location", value: "Kuala Lumpur International Airport" },
            { icon: Mail, label: "Email Sent", value: "ahmad@email.com" },
          ].map(({ icon: Icon, label, value }) => (
            <div key={label} className="flex items-center gap-3 px-3 py-2.5 rounded-xl bg-slate-50">
              <Icon size={16} className="text-blue-600 flex-shrink-0" />
              <div>
                <p className="text-xs text-slate-400">{label}</p>
                <p className="font-semibold text-slate-800">{value}</p>
              </div>
            </div>
          ))}
        </div>
        <div className="flex justify-between font-semibold text-base border-t border-slate-100 pt-4">
          <span className="text-slate-700">Amount Paid</span>
          <span className="text-green-600">{formatCurrency(total)}</span>
        </div>
      </div>
      <div className="flex flex-col gap-3">
        <Button variant="primary" size="lg" fullWidth leftIcon={<Download size={18} />}>Download Receipt (PDF)</Button>
        <Button variant="outline" size="lg" fullWidth leftIcon={<Share2 size={18} />}>Share Booking</Button>
        <Link href="/dashboard"><Button variant="ghost" size="lg" fullWidth>Go to My Dashboard</Button></Link>
      </div>
      <p className="text-center text-xs text-slate-400 mt-6">
        Need help? <a href="mailto:hello@gmcarrental.com" className="text-blue-600">hello@gmcarrental.com</a>
      </p>
    </div>
  );
}

export default function ConfirmationPage() {
  return (
    <div className="min-h-screen bg-slate-50 pt-16 flex items-center justify-center">
      <React.Suspense fallback={<div className="text-slate-500 p-10">Loading...</div>}>
        <ConfirmationContent />
      </React.Suspense>
    </div>
  );
}
