"use client";

import * as React from "react";
import { use } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { CreditCard, Smartphone, Building2, QrCode, Lock, Shield } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatCurrency } from "@/lib/utils";
import { cn } from "@/lib/utils";

const PAYMENT_METHODS = [
  { id: "stripe", label: "Credit / Debit Card", icon: CreditCard, desc: "Visa, Mastercard, AmEx" },
  { id: "fpx", label: "FPX Online Banking", icon: Building2, desc: "Maybank, CIMB, Public Bank & more" },
  { id: "duitnow", label: "DuitNow QR", icon: QrCode, desc: "Scan & pay via any bank app" },
  { id: "toyyibpay", label: "ToyyibPay", icon: Smartphone, desc: "Local payment gateway" },
];

const FPX_BANKS = ["Maybank2U", "CIMB Clicks", "Public Bank", "Hong Leong Bank", "RHB Bank", "AmBank", "Bank Islam", "Bank Muamalat", "OCBC Bank", "Standard Chartered"];

export default function CheckoutPage({ params }: { params: Promise<{ bookingId: string }> }) {
  const { bookingId } = use(params);
  const searchParams = useSearchParams();
  const router = useRouter();

  const total = Number(searchParams.get("total") || "500");
  const days = Number(searchParams.get("days") || "1");

  const [method, setMethod] = React.useState("stripe");
  const [loading, setLoading] = React.useState(false);
  const [card, setCard] = React.useState({ number: "", expiry: "", cvv: "", name: "" });
  const [fpxBank, setFpxBank] = React.useState("");
  const [agreed, setAgreed] = React.useState(false);

  const handlePay = async () => {
    if (!agreed) { alert("Please accept the Terms & Conditions."); return; }
    setLoading(true);
    await new Promise((r) => setTimeout(r, 2000)); // Simulate payment
    router.push(`/confirmation?ref=GM-${Math.random().toString(36).substring(2, 8).toUpperCase()}&total=${total}`);
  };

  return (
    <div className="min-h-screen bg-slate-50 pt-16">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <h1 className="text-2xl font-black text-slate-900 mb-8">Secure Checkout</h1>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2">
            {/* Payment method selection */}
            <div className="bg-white rounded-2xl border border-slate-100 p-6 mb-6">
              <h2 className="text-lg font-bold text-slate-900 mb-4">Payment Method</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {PAYMENT_METHODS.map(({ id, label, icon: Icon, desc }) => (
                  <button key={id} onClick={() => setMethod(id)}
                    className={cn(
                      "flex items-start gap-3 p-4 rounded-xl border-2 text-left transition-all",
                      method === id ? "border-blue-500 bg-blue-50" : "border-slate-100 hover:border-slate-200"
                    )}>
                    <div className={cn("w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0",
                      method === id ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-500")}>
                      <Icon size={18} />
                    </div>
                    <div>
                      <p className="font-semibold text-slate-900 text-sm">{label}</p>
                      <p className="text-xs text-slate-500 mt-0.5">{desc}</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Payment form */}
            <div className="bg-white rounded-2xl border border-slate-100 p-6 mb-6">
              {method === "stripe" && (
                <div>
                  <h2 className="text-lg font-bold text-slate-900 mb-4 flex items-center gap-2">
                    <Lock size={18} className="text-green-500" /> Card Details
                  </h2>
                  <div className="flex flex-col gap-4">
                    <Input label="Cardholder Name" value={card.name} onChange={(e) => setCard({ ...card, name: e.target.value })} placeholder="As printed on card" required />
                    <Input label="Card Number" value={card.number} onChange={(e) => setCard({ ...card, number: e.target.value.replace(/\D/g, "").slice(0, 16) })} placeholder="1234 5678 9012 3456" required />
                    <div className="grid grid-cols-2 gap-4">
                      <Input label="Expiry Date" value={card.expiry} onChange={(e) => setCard({ ...card, expiry: e.target.value })} placeholder="MM / YY" required />
                      <Input label="CVV" value={card.cvv} onChange={(e) => setCard({ ...card, cvv: e.target.value.slice(0, 4) })} placeholder="123" type="password" required />
                    </div>
                  </div>
                </div>
              )}

              {method === "fpx" && (
                <div>
                  <h2 className="text-lg font-bold text-slate-900 mb-4">Select Your Bank</h2>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {FPX_BANKS.map((bank) => (
                      <button key={bank} onClick={() => setFpxBank(bank)}
                        className={cn("p-3 rounded-xl border-2 text-sm font-medium transition-all",
                          fpxBank === bank ? "border-blue-500 bg-blue-50 text-blue-700" : "border-slate-200 hover:border-slate-300 text-slate-700")}>
                        {bank}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {method === "duitnow" && (
                <div className="text-center py-6">
                  <h2 className="text-lg font-bold text-slate-900 mb-4">Scan to Pay</h2>
                  <div className="w-48 h-48 bg-slate-100 rounded-2xl mx-auto flex items-center justify-center mb-4 border-4 border-blue-600">
                    <QrCode size={80} className="text-slate-400" />
                  </div>
                  <p className="text-sm text-slate-500">Open your bank app, tap Scan, and scan this QR code.</p>
                  <p className="text-sm font-bold text-slate-900 mt-3">Amount: {formatCurrency(total)}</p>
                </div>
              )}

              {method === "toyyibpay" && (
                <div className="text-center py-6">
                  <h2 className="text-lg font-bold text-slate-900 mb-4">ToyyibPay</h2>
                  <div className="w-16 h-16 bg-green-100 rounded-2xl mx-auto flex items-center justify-center mb-4">
                    <Smartphone size={32} className="text-green-600" />
                  </div>
                  <p className="text-sm text-slate-500 mb-4">Click the button below to be redirected to ToyyibPay's secure payment page.</p>
                  <p className="text-sm font-bold text-slate-900">Amount: {formatCurrency(total)}</p>
                </div>
              )}
            </div>

            {/* Terms */}
            <div className="bg-white rounded-2xl border border-slate-100 p-5">
              <label className="flex items-start gap-3 cursor-pointer">
                <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded border-slate-300 accent-blue-600 cursor-pointer" />
                <span className="text-sm text-slate-600 leading-relaxed">
                  I agree to the <a href="/terms" className="text-blue-600 hover:underline">Terms & Conditions</a> and{" "}
                  <a href="/privacy" className="text-blue-600 hover:underline">Privacy Policy</a>. I confirm that all information provided is accurate and I am authorized to make this booking.
                </span>
              </label>
            </div>
          </div>

          {/* Summary */}
          <div>
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 sticky top-28">
              <h3 className="font-bold text-slate-900 mb-4">Order Summary</h3>
              <div className="flex flex-col gap-3 text-sm mb-4">
                <div className="flex justify-between"><span className="text-slate-500">Rental ({days} days)</span><span className="font-medium">{formatCurrency(total * 0.87)}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">Tax (6%)</span><span className="font-medium">{formatCurrency(total * 0.06)}</span></div>
                <div className="flex justify-between font-bold text-base pt-3 border-t border-slate-100">
                  <span>Total Due Now</span><span className="text-blue-600">{formatCurrency(total)}</span>
                </div>
              </div>

              <Button variant="primary" size="lg" fullWidth loading={loading} onClick={handlePay} disabled={!agreed}>
                <Lock size={16} />
                Pay {formatCurrency(total)}
              </Button>

              <div className="flex items-center justify-center gap-2 mt-3">
                <Shield size={14} className="text-green-500" />
                <p className="text-xs text-slate-500">256-bit SSL encrypted. Your data is safe.</p>
              </div>

              <div className="mt-4 flex flex-wrap justify-center gap-2 opacity-60">
                {["VISA", "MC", "FPX", "JCB"].map((b) => (
                  <span key={b} className="text-xs border border-slate-200 rounded px-2 py-0.5 font-bold text-slate-500">{b}</span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
